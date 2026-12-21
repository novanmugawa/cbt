
-- =========================================================
-- 058 EXAM QUESTION BANK IMPORT RETRY ERROR RESOLUTION
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================


-- =========================================================
-- ADDITIONAL ERROR RESOLUTION METADATA
-- =========================================================

ALTER TABLE public.exam_question_import_errors
ADD COLUMN IF NOT EXISTS retry_id UUID
REFERENCES public.exam_question_import_retries(id)
ON DELETE SET NULL;

ALTER TABLE public.exam_question_import_errors
ADD COLUMN IF NOT EXISTS retry_attempt INTEGER
NOT NULL DEFAULT 0;

ALTER TABLE public.exam_question_import_errors
ADD COLUMN IF NOT EXISTS resolution_note TEXT;

ALTER TABLE public.exam_question_import_errors
ADD COLUMN IF NOT EXISTS last_retry_at TIMESTAMPTZ;


CREATE INDEX IF NOT EXISTS
idx_import_errors_retry_id
ON public.exam_question_import_errors(retry_id);

CREATE INDEX IF NOT EXISTS
idx_import_errors_resolution_status
ON public.exam_question_import_errors(resolution_status);

CREATE INDEX IF NOT EXISTS
idx_import_errors_unresolved_retry
ON public.exam_question_import_errors(history_id, retry_attempt)
WHERE resolution_status = 'unresolved';


-- =========================================================
-- FUNCTION 1: LINK ERROR TO RETRY
-- =========================================================

CREATE OR REPLACE FUNCTION
public.link_question_import_error_to_retry(
    p_error_id UUID,
    p_retry_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_error RECORD;
    v_retry RECORD;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_error_id IS NULL OR p_retry_id IS NULL THEN
        RAISE EXCEPTION 'Error ID dan Retry ID wajib diisi';
    END IF;

    SELECT *
    INTO v_error
    FROM public.exam_question_import_errors
    WHERE id = p_error_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data error tidak ditemukan';
    END IF;

    SELECT *
    INTO v_retry
    FROM public.exam_question_import_retries
    WHERE id = p_retry_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data retry tidak ditemukan';
    END IF;

    IF v_error.history_id <> v_retry.history_id
       OR v_error.batch_id <> v_retry.batch_id THEN
        RAISE EXCEPTION
            'Error dan retry berasal dari impor yang berbeda';
    END IF;

    UPDATE public.exam_question_import_errors
    SET
        retry_id = p_retry_id,
        retry_attempt = retry_attempt + 1,
        last_retry_at = NOW()
    WHERE id = p_error_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'error_id', p_error_id,
        'retry_id', p_retry_id,
        'retry_attempt', v_error.retry_attempt + 1
    );
END;
$$;


-- =========================================================
-- FUNCTION 2: RESOLVE IMPORT ERROR
-- =========================================================

CREATE OR REPLACE FUNCTION
public.resolve_question_import_retry_error(
    p_error_id UUID,
    p_actor_profile_id UUID,
    p_resolution_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_error RECORD;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_error_id IS NULL THEN
        RAISE EXCEPTION 'Error ID wajib diisi';
    END IF;

    IF p_actor_profile_id IS NULL THEN
        RAISE EXCEPTION 'Identitas petugas wajib diisi';
    END IF;

    IF p_resolution_note IS NULL
       OR LENGTH(TRIM(p_resolution_note)) = 0 THEN
        RAISE EXCEPTION 'Catatan penyelesaian wajib diisi';
    END IF;

    IF LENGTH(p_resolution_note) > 2000 THEN
        RAISE EXCEPTION 'Catatan maksimal 2000 karakter';
    END IF;

    SELECT *
    INTO v_error
    FROM public.exam_question_import_errors
    WHERE id = p_error_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data error tidak ditemukan';
    END IF;

    IF v_error.resolution_status = 'corrected' THEN
        RAISE EXCEPTION 'Error sudah diselesaikan';
    END IF;

    UPDATE public.exam_question_import_errors
    SET
        resolution_status = 'corrected',
        resolved_by = p_actor_profile_id,
        resolved_at = NOW(),
        resolution_note = TRIM(p_resolution_note)
    WHERE id = p_error_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'error_id', p_error_id,
        'resolution_status', 'corrected',
        'resolved_by', p_actor_profile_id,
        'resolved_at', NOW()
    );
END;
$$;


-- =========================================================
-- VIEW: RETRY ERROR RESOLUTION DETAIL
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_error_resolution
WITH (security_invoker = true)
AS
SELECT
    e.id AS error_id,
    e.history_id,
    e.batch_id,
    e.retry_id,
    e.row_number,
    e.error_code,
    e.error_category,
    e.error_message,
    e.column_name,
    e.resolution_status,
    e.resolution_note,
    e.retry_attempt,
    e.last_retry_at,
    e.resolved_at,
    e.created_at,

    e.resolved_by,

    COALESCE(
        resolver.full_name,
        'Belum diketahui'
    ) AS resolver_name,

    h.file_name,

    r.retry_number,
    r.retry_status

FROM public.exam_question_import_errors e

LEFT JOIN public.profiles resolver
    ON resolver.id = e.resolved_by

LEFT JOIN public.exam_question_import_history h
    ON h.id = e.history_id

LEFT JOIN public.exam_question_import_retries r
    ON r.id = e.retry_id;


-- =========================================================
-- VIEW: ERROR RESOLUTION SUMMARY
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_error_summary
WITH (security_invoker = true)
AS
SELECT
    COUNT(*) AS total_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'unresolved'
    ) AS unresolved_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'corrected'
    ) AS resolved_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'ignored'
    ) AS ignored_errors,

    COUNT(*) FILTER (
        WHERE retry_id IS NOT NULL
    ) AS errors_with_retry,

    COALESCE(
        SUM(retry_attempt),
        0
    ) AS total_retry_attempts,

    MAX(last_retry_at) AS last_retry_at

FROM public.exam_question_import_errors;


-- =========================================================
-- VIEW PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE
public.v_question_import_retry_error_resolution,
public.v_question_import_retry_error_summary
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
public.v_question_import_retry_error_resolution,
public.v_question_import_retry_error_summary
TO service_role;


-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.link_question_import_error_to_retry(UUID, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.resolve_question_import_retry_error(UUID, UUID, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.link_question_import_error_to_retry(UUID, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.resolve_question_import_retry_error(UUID, UUID, TEXT)
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON FUNCTION
public.link_question_import_error_to_retry(UUID, UUID)
IS 'Menghubungkan catatan error impor dengan percobaan retry.';

COMMENT ON FUNCTION
public.resolve_question_import_retry_error(UUID, UUID, TEXT)
IS 'Menandai error impor telah diselesaikan beserta catatan perbaikannya.';
