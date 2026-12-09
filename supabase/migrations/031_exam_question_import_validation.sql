
-- ============================================================
-- 031_EXAM_QUESTION_IMPORT_VALIDATION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Validasi data soal sebelum masuk bank soal.
-- ============================================================


-- ============================================================
-- 1. FUNCTION VALIDASI SATU SOAL
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_import_question(
    p_question JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    v_errors JSONB := '[]'::JSONB;

    v_type TEXT;
    v_text TEXT;
    v_points NUMERIC;

    v_options JSONB;
    v_option JSONB;

    v_option_count INTEGER := 0;
    v_correct_count INTEGER := 0;

BEGIN

    -- Data harus berupa JSON object.
    IF p_question IS NULL
       OR jsonb_typeof(p_question) <> 'object'
    THEN
        RETURN jsonb_build_object(
            'valid', FALSE,
            'errors', jsonb_build_array(
                'Data soal harus berupa object JSON.'
            )
        );
    END IF;


    -- Jenis soal.
    v_type := lower(
        COALESCE(
            p_question->>'question_type',
            ''
        )
    );

    IF v_type NOT IN (
        'multiple_choice',
        'essay'
    ) THEN
        v_errors := v_errors || jsonb_build_array(
            'Jenis soal harus multiple_choice atau essay.'
        );
    END IF;


    -- Teks soal.
    v_text := trim(
        COALESCE(
            p_question->>'question_text',
            ''
        )
    );

    IF v_text = '' THEN
        v_errors := v_errors || jsonb_build_array(
            'Teks soal tidak boleh kosong.'
        );
    END IF;


    -- Bobot nilai.
    BEGIN
        v_points := NULLIF(
            p_question->>'points',
            ''
        )::NUMERIC;
    EXCEPTION WHEN OTHERS THEN
        v_points := NULL;
    END;

    IF v_points IS NULL OR v_points <= 0 THEN
        v_errors := v_errors || jsonb_build_array(
            'Bobot nilai harus berupa angka lebih besar dari nol.'
        );
    END IF;


    -- Validasi pilihan ganda.
    IF v_type = 'multiple_choice' THEN

        v_options := p_question->'options';

        IF v_options IS NULL
           OR jsonb_typeof(v_options) <> 'array'
        THEN
            v_errors := v_errors || jsonb_build_array(
                'Pilihan jawaban harus berupa JSON array.'
            );

        ELSE

            v_option_count := jsonb_array_length(
                v_options
            );

            IF v_option_count < 2 THEN
                v_errors := v_errors || jsonb_build_array(
                    'Pilihan ganda minimal memiliki dua opsi.'
                );
            END IF;

            IF v_option_count > 10 THEN
                v_errors := v_errors || jsonb_build_array(
                    'Pilihan ganda maksimal memiliki sepuluh opsi.'
                );
            END IF;

            FOR v_option IN
                SELECT value
                FROM jsonb_array_elements(v_options)
            LOOP

                IF jsonb_typeof(v_option) <> 'object' THEN
                    v_errors := v_errors || jsonb_build_array(
                        'Setiap opsi harus berupa object JSON.'
                    );

                    CONTINUE;
                END IF;

                IF trim(
                    COALESCE(
                        v_option->>'option_text',
                        ''
                    )
                ) = '' THEN
                    v_errors := v_errors || jsonb_build_array(
                        'Teks pilihan jawaban tidak boleh kosong.'
                    );
                END IF;

                IF jsonb_typeof(
                    v_option->'is_correct'
                ) <> 'boolean' THEN
                    v_errors := v_errors || jsonb_build_array(
                        'Status kunci jawaban harus berupa boolean.'
                    );

                ELSIF (
                    v_option->>'is_correct'
                )::BOOLEAN = TRUE THEN

                    v_correct_count := v_correct_count + 1;

                END IF;

            END LOOP;

            IF v_correct_count <> 1 THEN
                v_errors := v_errors || jsonb_build_array(
                    'Pilihan ganda harus memiliki tepat satu jawaban benar.'
                );
            END IF;

        END IF;

    END IF;


    -- Validasi esai.
    IF v_type = 'essay' THEN

        IF p_question ? 'options'
           AND jsonb_typeof(
               p_question->'options'
           ) = 'array'
           AND jsonb_array_length(
               p_question->'options'
           ) > 0
        THEN
            v_errors := v_errors || jsonb_build_array(
                'Soal esai tidak boleh memiliki pilihan jawaban.'
            );
        END IF;

    END IF;


    RETURN jsonb_build_object(
        'valid',
        jsonb_array_length(v_errors) = 0,

        'error_count',
        jsonb_array_length(v_errors),

        'errors',
        v_errors
    );

END;
$$;


-- ============================================================
-- 2. FUNCTION VALIDASI SELURUH BATCH
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_question_import_batch(
    p_batch_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_batch public.exam_question_import_batches%ROWTYPE;
    v_item RECORD;

    v_validation JSONB;

    v_total INTEGER := 0;
    v_valid INTEGER := 0;
    v_invalid INTEGER := 0;

BEGIN

    SELECT *
    INTO v_batch
    FROM public.exam_question_import_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch impor tidak ditemukan.';
    END IF;

    IF v_batch.status IN (
        'completed',
        'cancelled'
    ) THEN
        RAISE EXCEPTION
            'Batch sudah selesai atau dibatalkan.';
    END IF;


    FOR v_item IN
        SELECT id, raw_data
        FROM public.exam_question_import_items
        WHERE batch_id = p_batch_id
        ORDER BY row_number
        FOR UPDATE
    LOOP

        v_total := v_total + 1;

        v_validation :=
            public.validate_import_question(
                v_item.raw_data
            );

        IF (
            v_validation->>'valid'
        )::BOOLEAN THEN

            UPDATE public.exam_question_import_items
            SET
                normalized_data = v_item.raw_data,
                validation_errors = '[]'::JSONB,
                status = 'valid',
                updated_at = NOW()
            WHERE id = v_item.id;

            v_valid := v_valid + 1;

        ELSE

            UPDATE public.exam_question_import_items
            SET
                normalized_data = NULL,
                validation_errors =
                    v_validation->'errors',
                status = 'invalid',
                updated_at = NOW()
            WHERE id = v_item.id;

            v_invalid := v_invalid + 1;

        END IF;

    END LOOP;


    UPDATE public.exam_question_import_batches
    SET
        total_rows = v_total,
        valid_rows = v_valid,
        invalid_rows = v_invalid,
        status = CASE
            WHEN v_total = 0 THEN 'failed'
            WHEN v_invalid = 0 THEN 'processing'
            ELSE 'completed_with_errors'
        END,
        updated_at = NOW()
    WHERE id = p_batch_id;


    RETURN jsonb_build_object(
        'success', TRUE,
        'batch_id', p_batch_id,
        'total_rows', v_total,
        'valid_rows', v_valid,
        'invalid_rows', v_invalid
    );

END;
$$;


-- ============================================================
-- 3. PERMISSION
-- ============================================================

REVOKE ALL ON FUNCTION
public.validate_import_question(JSONB)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.validate_question_import_batch(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.validate_question_import_batch(UUID)
TO service_role;


-- ============================================================
-- SELESAI
-- ============================================================
