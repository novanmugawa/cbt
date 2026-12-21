
-- =========================================================
-- 055 EXAM QUESTION BANK IMPORT RETRY COMMIT
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

CREATE OR REPLACE FUNCTION
public.execute_question_import_retry(
    p_retry_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_retry RECORD;
    v_validation_result JSONB;
    v_commit_result JSONB;

    v_success_count INTEGER := 0;
    v_failed_count INTEGER := 0;
    v_total_count INTEGER := 0;

    v_final_status TEXT;
BEGIN
    -- Hanya backend service role yang boleh menjalankan fungsi.
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_retry_id IS NULL THEN
        RAISE EXCEPTION 'Retry ID wajib diisi';
    END IF;

    -- Kunci retry agar tidak dieksekusi bersamaan.
    SELECT *
    INTO v_retry
    FROM public.exam_question_import_retries
    WHERE id = p_retry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data retry tidak ditemukan';
    END IF;

    IF v_retry.retry_status <> 'processing' THEN
        RAISE EXCEPTION
            'Retry tidak dapat dijalankan. Status saat ini: %',
            v_retry.retry_status;
    END IF;

    -- Pastikan batch terkait masih tersedia.
    PERFORM 1
    FROM public.exam_question_import_batches
    WHERE id = v_retry.batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch impor tidak ditemukan';
    END IF;

    -- Pastikan history dan batch saling terkait.
    IF NOT EXISTS (
        SELECT 1
        FROM public.exam_question_import_history h
        WHERE h.id = v_retry.history_id
          AND h.batch_id = v_retry.batch_id
    ) THEN
        RAISE EXCEPTION
            'Riwayat impor tidak cocok dengan batch';
    END IF;

    -- Validasi ulang item pending.
    v_validation_result :=
        public.validate_question_import_retry(
            v_retry.batch_id
        );

    -- Commit item yang berstatus valid.
    v_commit_result :=
        public.commit_question_import_batch(
            v_retry.batch_id
        );

    -- Hitung hasil berdasarkan status aktual item.
    SELECT
        COUNT(*) FILTER (
            WHERE question_id IS NOT NULL
        )::INTEGER,

        COUNT(*) FILTER (
            WHERE question_id IS NULL
              AND status IN ('invalid', 'failed')
        )::INTEGER,

        COUNT(*)::INTEGER

    INTO
        v_success_count,
        v_failed_count,
        v_total_count

    FROM public.exam_question_import_items
    WHERE batch_id = v_retry.batch_id;

    -- Tentukan status akhir retry.
    IF v_failed_count = 0 THEN
        v_final_status := 'completed';
    ELSIF v_success_count > 0 THEN
        v_final_status := 'completed_with_errors';
    ELSE
        v_final_status := 'failed';
    END IF;

    -- Simpan hasil retry.
    UPDATE public.exam_question_import_retries
    SET
        total_items = v_total_count,
        successful_items = v_success_count,
        failed_items = v_failed_count,
        retry_status = v_final_status,
        completed_at = NOW(),
        error_summary = CASE
            WHEN v_failed_count > 0 THEN
                jsonb_build_object(
                    'failed_items', v_failed_count,
                    'message',
                    'Sebagian item masih gagal diproses'
                )
            ELSE '[]'::JSONB
        END
    WHERE id = p_retry_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'retry_id', p_retry_id,
        'batch_id', v_retry.batch_id,
        'retry_status', v_final_status,
        'total_items', v_total_count,
        'successful_items', v_success_count,
        'failed_items', v_failed_count,
        'validation_result', v_validation_result,
        'commit_result', v_commit_result,
        'completed_at', NOW()
    );
END;
$$;


-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.execute_question_import_retry(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.execute_question_import_retry(UUID)
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON FUNCTION
public.execute_question_import_retry(UUID)
IS
'Menjalankan validasi ulang dan commit item impor yang gagal melalui proses retry.';
