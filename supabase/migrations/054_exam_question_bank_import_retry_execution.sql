
-- =========================================================
-- 054 EXAM QUESTION BANK IMPORT RETRY EXECUTION
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- Indeks untuk mengambil item impor yang gagal.
CREATE INDEX IF NOT EXISTS
idx_import_items_retry_candidates
ON public.exam_question_import_items
(batch_id, status, row_number);


-- =========================================================
-- FUNCTION: GET RETRY CANDIDATES
-- Mengambil daftar item yang boleh dicoba ulang.
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_question_import_retry_candidates(
    p_batch_id UUID,
    p_limit INTEGER DEFAULT 500
)
RETURNS TABLE (
    item_id UUID,
    row_number INTEGER,
    raw_data JSONB,
    normalized_data JSONB,
    validation_errors JSONB,
    previous_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_batch RECORD;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_batch_id IS NULL THEN
        RAISE EXCEPTION 'Batch ID wajib diisi';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
        RAISE EXCEPTION 'Limit harus antara 1 sampai 500';
    END IF;

    SELECT *
    INTO v_batch
    FROM public.exam_question_import_batches
    WHERE id = p_batch_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch impor tidak ditemukan';
    END IF;

    RETURN QUERY
    SELECT
        i.id,
        i.row_number,
        i.raw_data,
        i.normalized_data,
        i.validation_errors,
        i.status::TEXT
    FROM public.exam_question_import_items i
    WHERE i.batch_id = p_batch_id
      AND i.status IN ('invalid', 'failed')
      AND i.question_id IS NULL
    ORDER BY i.row_number
    LIMIT p_limit;
END;
$$;


-- =========================================================
-- FUNCTION: RESET FAILED ITEMS FOR RETRY
-- Hanya mengatur ulang item yang gagal.
-- Tidak mengubah item yang sudah berhasil.
-- =========================================================

CREATE OR REPLACE FUNCTION
public.reset_question_import_failed_items(
    p_batch_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_reset_count INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_batch_id IS NULL THEN
        RAISE EXCEPTION 'Batch ID wajib diisi';
    END IF;

    UPDATE public.exam_question_import_items
    SET
        status = 'pending',
        validation_errors = '[]'::JSONB
    WHERE batch_id = p_batch_id
      AND status IN ('invalid', 'failed')
      AND question_id IS NULL;

    GET DIAGNOSTICS v_reset_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'success', TRUE,
        'batch_id', p_batch_id,
        'reset_items', v_reset_count,
        'message', 'Item gagal berhasil disiapkan untuk retry'
    );
END;
$$;


-- =========================================================
-- FUNCTION: RETRY VALIDATION
-- Memvalidasi ulang item yang pending.
-- =========================================================

CREATE OR REPLACE FUNCTION
public.validate_question_import_retry(
    p_batch_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_item RECORD;
    v_validation JSONB;
    v_valid_count INTEGER := 0;
    v_invalid_count INTEGER := 0;
    v_total_count INTEGER := 0;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_batch_id IS NULL THEN
        RAISE EXCEPTION 'Batch ID wajib diisi';
    END IF;

    PERFORM 1
    FROM public.exam_question_import_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch impor tidak ditemukan';
    END IF;

    FOR v_item IN
        SELECT *
        FROM public.exam_question_import_items
        WHERE batch_id = p_batch_id
          AND status = 'pending'
          AND question_id IS NULL
        ORDER BY row_number
        FOR UPDATE
    LOOP
        v_total_count := v_total_count + 1;

        v_validation :=
            public.validate_import_question(
                COALESCE(
                    v_item.normalized_data,
                    v_item.raw_data
                )
            );

        IF COALESCE(
            (v_validation->>'valid')::BOOLEAN,
            FALSE
        ) THEN

            UPDATE public.exam_question_import_items
            SET
                status = 'valid',
                validation_errors = '[]'::JSONB
            WHERE id = v_item.id;

            v_valid_count := v_valid_count + 1;

        ELSE

            UPDATE public.exam_question_import_items
            SET
                status = 'invalid',
                validation_errors = COALESCE(
                    v_validation->'errors',
                    '[]'::JSONB
                )
            WHERE id = v_item.id;

            v_invalid_count := v_invalid_count + 1;

        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'success', TRUE,
        'batch_id', p_batch_id,
        'processed', v_total_count,
        'valid', v_valid_count,
        'invalid', v_invalid_count
    );
END;
$$;


-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.get_question_import_retry_candidates(UUID, INTEGER)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.reset_question_import_failed_items(UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.validate_question_import_retry(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_question_import_retry_candidates(UUID, INTEGER)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.reset_question_import_failed_items(UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.validate_question_import_retry(UUID)
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON FUNCTION
public.get_question_import_retry_candidates(UUID, INTEGER)
IS 'Mengambil item impor gagal yang dapat dicoba ulang.';

COMMENT ON FUNCTION
public.reset_question_import_failed_items(UUID)
IS 'Menyiapkan ulang item impor gagal tanpa mengubah item berhasil.';

COMMENT ON FUNCTION
public.validate_question_import_retry(UUID)
IS 'Melakukan validasi ulang terhadap item impor yang pending.';
