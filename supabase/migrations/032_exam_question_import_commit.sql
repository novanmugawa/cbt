
-- ============================================================
-- 032_EXAM_QUESTION_IMPORT_COMMIT.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Memasukkan soal tervalidasi ke bank soal utama.
-- ============================================================


-- ============================================================
-- 1. INDEX PENDUKUNG
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_import_items_valid
ON public.exam_question_import_items (
    batch_id,
    status
)
WHERE status = 'valid';


-- ============================================================
-- 2. FUNCTION COMMIT IMPOR SOAL
-- ============================================================

CREATE OR REPLACE FUNCTION public.commit_question_import_batch(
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

    v_question_id UUID;
    v_option JSONB;

    v_imported INTEGER := 0;
    v_failed INTEGER := 0;
    v_option_position INTEGER;

    v_question_type TEXT;
    v_question_text TEXT;
    v_points NUMERIC;
BEGIN

    -- Kunci batch agar tidak diproses bersamaan.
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

    IF v_batch.valid_rows <= 0 THEN
        RAISE EXCEPTION
            'Tidak ada soal valid untuk diimpor.';
    END IF;


    -- Tandai batch sedang diproses.
    UPDATE public.exam_question_import_batches
    SET
        status = 'processing',
        processing_started_at = COALESCE(
            processing_started_at,
            NOW()
        ),
        updated_at = NOW()
    WHERE id = p_batch_id;


    -- Proses hanya soal valid yang belum diimpor.
    FOR v_item IN
        SELECT *
        FROM public.exam_question_import_items
        WHERE batch_id = p_batch_id
          AND status = 'valid'
          AND question_id IS NULL
        ORDER BY row_number
        FOR UPDATE
    LOOP

        BEGIN

            v_question_type :=
                v_item.normalized_data->>'question_type';

            v_question_text :=
                v_item.normalized_data->>'question_text';

            v_points :=
                (v_item.normalized_data->>'points')::NUMERIC;


            -- Buat soal utama.
            INSERT INTO public.questions (
                subject_id,
                question_type,
                question_text,
                question_media,
                explanation,
                points,
                essay_rubric,
                is_active,
                created_by,
                created_at,
                updated_at
            )
            VALUES (
                v_batch.subject_id,
                v_question_type,
                v_question_text,
                v_item.normalized_data->'question_media',
                v_item.normalized_data->>'explanation',
                v_points,
                v_item.normalized_data->'essay_rubric',
                TRUE,
                v_batch.created_by,
                NOW(),
                NOW()
            )
            RETURNING id INTO v_question_id;


            -- Masukkan pilihan jawaban.
            IF v_question_type = 'multiple_choice' THEN

                v_option_position := 0;

                FOR v_option IN
                    SELECT value
                    FROM jsonb_array_elements(
                        v_item.normalized_data->'options'
                    )
                LOOP

                    v_option_position :=
                        v_option_position + 1;

                    INSERT INTO public.question_options (
                        question_id,
                        option_label,
                        option_text,
                        option_media,
                        is_correct,
                        sort_order,
                        created_at
                    )
                    VALUES (
                        v_question_id,
                        COALESCE(
                            v_option->>'option_label',
                            CHR(64 + v_option_position)
                        ),
                        v_option->>'option_text',
                        v_option->'option_media',
                        (v_option->>'is_correct')::BOOLEAN,
                        v_option_position,
                        NOW()
                    );

                END LOOP;

            END IF;


            -- Tandai item sudah diimpor.
            UPDATE public.exam_question_import_items
            SET
                status = 'imported',
                question_id = v_question_id,
                imported_at = NOW(),
                updated_at = NOW()
            WHERE id = v_item.id;

            v_imported := v_imported + 1;


        EXCEPTION WHEN OTHERS THEN

            UPDATE public.exam_question_import_items
            SET
                status = 'failed',
                validation_errors =
                    validation_errors ||
                    jsonb_build_array(
                        SQLERRM
                    ),
                updated_at = NOW()
            WHERE id = v_item.id;

            v_failed := v_failed + 1;

        END;

    END LOOP;


    -- Perbarui ringkasan batch.
    UPDATE public.exam_question_import_batches
    SET
        imported_rows = (
            SELECT COUNT(*)
            FROM public.exam_question_import_items
            WHERE batch_id = p_batch_id
              AND status = 'imported'
        ),

        valid_rows = (
            SELECT COUNT(*)
            FROM public.exam_question_import_items
            WHERE batch_id = p_batch_id
              AND status = 'valid'
        ),

        invalid_rows = (
            SELECT COUNT(*)
            FROM public.exam_question_import_items
            WHERE batch_id = p_batch_id
              AND status IN ('invalid', 'failed')
        ),

        status = CASE
            WHEN NOT EXISTS (
                SELECT 1
                FROM public.exam_question_import_items
                WHERE batch_id = p_batch_id
                  AND status IN ('valid', 'pending')
            )
            AND EXISTS (
                SELECT 1
                FROM public.exam_question_import_items
                WHERE batch_id = p_batch_id
                  AND status = 'failed'
            )
            THEN 'completed_with_errors'

            WHEN NOT EXISTS (
                SELECT 1
                FROM public.exam_question_import_items
                WHERE batch_id = p_batch_id
                  AND status IN ('valid', 'pending')
            )
            THEN 'completed'

            ELSE 'completed_with_errors'
        END,

        processing_finished_at = NOW(),
        updated_at = NOW()

    WHERE id = p_batch_id;


    RETURN jsonb_build_object(
        'success', TRUE,
        'batch_id', p_batch_id,
        'imported', v_imported,
        'failed', v_failed
    );

END;
$$;


-- ============================================================
-- 3. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.commit_question_import_batch(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.commit_question_import_batch(UUID)
TO service_role;


-- ============================================================
-- SELESAI
-- ============================================================
