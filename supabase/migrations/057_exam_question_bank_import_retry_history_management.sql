
-- =========================================================
-- 057 EXAM QUESTION BANK IMPORT RETRY HISTORY MANAGEMENT
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================


-- =========================================================
-- FUNCTION 1: GET RETRY DETAIL
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_question_import_retry_detail(
    p_retry_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_retry RECORD;
    v_audit JSONB;
    v_result JSONB;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_retry_id IS NULL THEN
        RAISE EXCEPTION 'Retry ID wajib diisi';
    END IF;

    SELECT
        r.*,
        h.file_name,
        h.file_format,
        h.subject_id
    INTO v_retry
    FROM public.exam_question_import_retries r
    JOIN public.exam_question_import_history h
        ON h.id = r.history_id
    WHERE r.id = p_retry_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Riwayat retry tidak ditemukan';
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', a.id,
                'action', a.action,
                'previous_status', a.previous_status,
                'new_status', a.new_status,
                'total_items', a.total_items,
                'successful_items', a.successful_items,
                'failed_items', a.failed_items,
                'details', a.details,
                'created_at', a.created_at
            )
            ORDER BY a.created_at
        ),
        '[]'::JSONB
    )
    INTO v_audit
    FROM public.exam_question_import_retry_audit a
    WHERE a.retry_id = p_retry_id;

    v_result := jsonb_build_object(
        'retry_id', v_retry.id,
        'history_id', v_retry.history_id,
        'batch_id', v_retry.batch_id,
        'retry_number', v_retry.retry_number,
        'retry_status', v_retry.retry_status,
        'file_name', v_retry.file_name,
        'file_format', v_retry.file_format,
        'subject_id', v_retry.subject_id,
        'total_items', v_retry.total_items,
        'successful_items', v_retry.successful_items,
        'failed_items', v_retry.failed_items,
        'error_summary', v_retry.error_summary,
        'started_at', v_retry.started_at,
        'completed_at', v_retry.completed_at,
        'created_at', v_retry.created_at,
        'audit_history', v_audit
    );

    RETURN v_result;
END;
$$;


-- =========================================================
-- FUNCTION 2: GET RETRY HISTORY BY BATCH
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_question_import_retry_history_by_batch(
    p_batch_id UUID,
    p_limit INTEGER DEFAULT 50,
    p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_records JSONB;
    v_total INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_batch_id IS NULL THEN
        RAISE EXCEPTION 'Batch ID wajib diisi';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 200 THEN
        RAISE EXCEPTION 'Limit harus antara 1 sampai 200';
    END IF;

    IF p_offset IS NULL OR p_offset < 0 THEN
        RAISE EXCEPTION 'Offset tidak valid';
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_total
    FROM public.exam_question_import_retries r
    WHERE r.batch_id = p_batch_id;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'retry_id', r.id,
                'retry_number', r.retry_number,
                'retry_status', r.retry_status,
                'total_items', r.total_items,
                'successful_items', r.successful_items,
                'failed_items', r.failed_items,
                'error_summary', r.error_summary,
                'started_at', r.started_at,
                'completed_at', r.completed_at
            )
            ORDER BY r.retry_number DESC
        ),
        '[]'::JSONB
    )
    INTO v_records
    FROM (
        SELECT *
        FROM public.exam_question_import_retries
        WHERE batch_id = p_batch_id
        ORDER BY retry_number DESC
        LIMIT p_limit
        OFFSET p_offset
    ) r;

    RETURN jsonb_build_object(
        'batch_id', p_batch_id,
        'total_records', v_total,
        'limit', p_limit,
        'offset', p_offset,
        'records', v_records
    );
END;
$$;


-- =========================================================
-- FUNCTION 3: GET RETRY HISTORY BY IMPORT HISTORY
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_question_import_retry_history(
    p_history_id UUID,
    p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_records JSONB;
    v_total INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_history_id IS NULL THEN
        RAISE EXCEPTION 'History ID wajib diisi';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 200 THEN
        RAISE EXCEPTION 'Limit harus antara 1 sampai 200';
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_total
    FROM public.exam_question_import_retries
    WHERE history_id = p_history_id;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'retry_id', r.id,
                'retry_number', r.retry_number,
                'retry_status', r.retry_status,
                'total_items', r.total_items,
                'successful_items', r.successful_items,
                'failed_items', r.failed_items,
                'started_at', r.started_at,
                'completed_at', r.completed_at
            )
            ORDER BY r.retry_number DESC
        ),
        '[]'::JSONB
    )
    INTO v_records
    FROM (
        SELECT *
        FROM public.exam_question_import_retries
        WHERE history_id = p_history_id
        ORDER BY retry_number DESC
        LIMIT p_limit
    ) r;

    RETURN jsonb_build_object(
        'history_id', p_history_id,
        'total_records', v_total,
        'records', v_records
    );
END;
$$;


-- =========================================================
-- INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS
idx_import_retry_history_created
ON public.exam_question_import_retries
(history_id, created_at DESC);

CREATE INDEX IF NOT EXISTS
idx_import_retry_batch_number
ON public.exam_question_import_retries
(batch_id, retry_number DESC);


-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.get_question_import_retry_detail(UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_question_import_retry_history_by_batch(UUID, INTEGER, INTEGER)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_question_import_retry_history(UUID, INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_question_import_retry_detail(UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.get_question_import_retry_history_by_batch(UUID, INTEGER, INTEGER)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.get_question_import_retry_history(UUID, INTEGER)
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON FUNCTION
public.get_question_import_retry_detail(UUID)
IS 'Mengambil detail retry beserta riwayat audit aktivitas.';

COMMENT ON FUNCTION
public.get_question_import_retry_history_by_batch(UUID, INTEGER, INTEGER)
IS 'Mengambil riwayat retry berdasarkan batch impor.';

COMMENT ON FUNCTION
public.get_question_import_retry_history(UUID, INTEGER)
IS 'Mengambil riwayat retry berdasarkan riwayat impor.';
