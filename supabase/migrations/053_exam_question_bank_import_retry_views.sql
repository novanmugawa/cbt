
-- =========================================================
-- 053 EXAM QUESTION BANK IMPORT RETRY VIEWS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- =========================================================
-- VIEW 1: DETAIL RIWAYAT RETRY
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_history
WITH (security_invoker = true)
AS
SELECT
    r.id,
    r.history_id,
    r.batch_id,
    r.retried_by,
    r.retry_number,
    r.total_items,
    r.successful_items,
    r.failed_items,
    r.retry_status,
    r.error_summary,
    r.started_at,
    r.completed_at,
    r.created_at,

    h.file_name,
    h.file_format,
    h.subject_id,

    COALESCE(
        p.full_name,
        'Tidak diketahui'
    ) AS retrier_name,

    CASE
        WHEN r.total_items = 0 THEN 0
        ELSE ROUND(
            r.successful_items::NUMERIC
            / r.total_items::NUMERIC * 100,
            2
        )
    END AS success_percentage,

    CASE
        WHEN r.completed_at IS NULL THEN NULL
        ELSE ROUND(
            EXTRACT(
                EPOCH FROM (r.completed_at - r.started_at)
            )::NUMERIC,
            2
        )
    END AS duration_seconds

FROM public.exam_question_import_retries r

JOIN public.exam_question_import_history h
    ON h.id = r.history_id

LEFT JOIN public.profiles p
    ON p.id = r.retried_by;


-- =========================================================
-- VIEW 2: RINGKASAN RETRY
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_summary
WITH (security_invoker = true)
AS
SELECT
    COUNT(*) AS total_retries,

    COUNT(*) FILTER (
        WHERE retry_status = 'processing'
    ) AS processing_retries,

    COUNT(*) FILTER (
        WHERE retry_status = 'completed'
    ) AS completed_retries,

    COUNT(*) FILTER (
        WHERE retry_status = 'completed_with_errors'
    ) AS retries_with_errors,

    COUNT(*) FILTER (
        WHERE retry_status = 'failed'
    ) AS failed_retries,

    COUNT(*) FILTER (
        WHERE retry_status = 'cancelled'
    ) AS cancelled_retries,

    COALESCE(SUM(total_items), 0) AS total_items,

    COALESCE(SUM(successful_items), 0) AS successful_items,

    COALESCE(SUM(failed_items), 0) AS failed_items

FROM public.exam_question_import_retries;


-- =========================================================
-- VIEW 3: STATISTIK RETRY PER PENGGUNA
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_by_user
WITH (security_invoker = true)
AS
SELECT
    r.retried_by,

    COALESCE(
        p.full_name,
        'Tidak diketahui'
    ) AS retrier_name,

    COUNT(*) AS total_retries,

    COALESCE(SUM(r.total_items), 0) AS total_items,

    COALESCE(SUM(r.successful_items), 0) AS successful_items,

    COALESCE(SUM(r.failed_items), 0) AS failed_items,

    MAX(r.started_at) AS last_retry_at

FROM public.exam_question_import_retries r

LEFT JOIN public.profiles p
    ON p.id = r.retried_by

GROUP BY
    r.retried_by,
    p.full_name;


-- =========================================================
-- VIEW 4: RETRY PER FILE IMPOR
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_by_file
WITH (security_invoker = true)
AS
SELECT
    h.id AS history_id,
    h.file_name,
    h.file_format,
    h.subject_id,

    COUNT(r.id) AS total_retries,

    COALESCE(SUM(r.total_items), 0) AS total_items,

    COALESCE(SUM(r.successful_items), 0) AS successful_items,

    COALESCE(SUM(r.failed_items), 0) AS failed_items,

    MAX(r.started_at) AS last_retry_at

FROM public.exam_question_import_history h

LEFT JOIN public.exam_question_import_retries r
    ON r.history_id = h.id

GROUP BY
    h.id,
    h.file_name,
    h.file_format,
    h.subject_id;


-- =========================================================
-- VIEW 5: RETRY YANG MASIH BERJALAN
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_processing
WITH (security_invoker = true)
AS
SELECT
    r.id,
    r.history_id,
    r.batch_id,
    r.retried_by,
    r.retry_number,
    r.total_items,
    r.successful_items,
    r.failed_items,
    r.started_at,

    h.file_name,
    h.subject_id,

    COALESCE(
        p.full_name,
        'Tidak diketahui'
    ) AS retrier_name

FROM public.exam_question_import_retries r

JOIN public.exam_question_import_history h
    ON h.id = r.history_id

LEFT JOIN public.profiles p
    ON p.id = r.retried_by

WHERE r.retry_status = 'processing';


-- =========================================================
-- VIEW PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE
public.v_question_import_retry_history,
public.v_question_import_retry_summary,
public.v_question_import_retry_by_user,
public.v_question_import_retry_by_file,
public.v_question_import_retry_processing
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
public.v_question_import_retry_history,
public.v_question_import_retry_summary,
public.v_question_import_retry_by_user,
public.v_question_import_retry_by_file,
public.v_question_import_retry_processing
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON VIEW public.v_question_import_retry_history
IS 'Detail riwayat percobaan ulang impor soal.';

COMMENT ON VIEW public.v_question_import_retry_summary
IS 'Ringkasan seluruh percobaan ulang impor soal.';

COMMENT ON VIEW public.v_question_import_retry_by_user
IS 'Statistik retry berdasarkan pengguna.';

COMMENT ON VIEW public.v_question_import_retry_by_file
IS 'Statistik retry berdasarkan file impor.';

COMMENT ON VIEW public.v_question_import_retry_processing
IS 'Daftar retry yang masih berjalan.';
