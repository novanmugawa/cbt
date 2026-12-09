
-- =========================================================
-- 048 EXAM QUESTION BANK IMPORT HISTORY VIEWS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- =========================================================
-- VIEW 1: DETAIL RIWAYAT IMPOR
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_history
WITH (security_invoker = true)
AS
SELECT
    h.id,
    h.batch_id,
    h.subject_id,
    h.imported_by,
    h.file_name,
    h.file_format,
    h.total_rows,
    h.successful_rows,
    h.failed_rows,
    h.skipped_rows,
    h.import_status,
    h.error_summary,
    h.started_at,
    h.completed_at,
    h.created_at,

    COALESCE(
        p.full_name,
        'Tidak diketahui'
    ) AS importer_name,

    CASE
        WHEN h.total_rows = 0 THEN 0
        ELSE ROUND(
            h.successful_rows::NUMERIC
            / h.total_rows::NUMERIC * 100,
            2
        )
    END AS success_percentage,

    CASE
        WHEN h.completed_at IS NULL THEN NULL
        ELSE ROUND(
            EXTRACT(
                EPOCH FROM (h.completed_at - h.started_at)
            )::NUMERIC,
            2
        )
    END AS duration_seconds

FROM public.exam_question_import_history h

LEFT JOIN public.profiles p
    ON p.id = h.imported_by;


-- =========================================================
-- VIEW 2: RINGKASAN STATUS IMPOR
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_history_summary
WITH (security_invoker = true)
AS
SELECT
    COUNT(*) AS total_imports,

    COUNT(*) FILTER (
        WHERE import_status = 'processing'
    ) AS processing_imports,

    COUNT(*) FILTER (
        WHERE import_status = 'completed'
    ) AS completed_imports,

    COUNT(*) FILTER (
        WHERE import_status = 'completed_with_errors'
    ) AS imports_with_errors,

    COUNT(*) FILTER (
        WHERE import_status = 'failed'
    ) AS failed_imports,

    COUNT(*) FILTER (
        WHERE import_status = 'cancelled'
    ) AS cancelled_imports,

    COALESCE(SUM(total_rows), 0) AS total_rows,

    COALESCE(SUM(successful_rows), 0) AS successful_rows,

    COALESCE(SUM(failed_rows), 0) AS failed_rows,

    COALESCE(SUM(skipped_rows), 0) AS skipped_rows

FROM public.exam_question_import_history;


-- =========================================================
-- VIEW 3: STATISTIK IMPOR PER PENGGUNA
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_history_by_user
WITH (security_invoker = true)
AS
SELECT
    h.imported_by,

    COALESCE(
        p.full_name,
        'Tidak diketahui'
    ) AS importer_name,

    COUNT(*) AS total_imports,

    COALESCE(SUM(h.total_rows), 0) AS total_rows,

    COALESCE(SUM(h.successful_rows), 0) AS successful_rows,

    COALESCE(SUM(h.failed_rows), 0) AS failed_rows,

    COALESCE(SUM(h.skipped_rows), 0) AS skipped_rows,

    MAX(h.started_at) AS last_import_at

FROM public.exam_question_import_history h

LEFT JOIN public.profiles p
    ON p.id = h.imported_by

GROUP BY
    h.imported_by,
    p.full_name;


-- =========================================================
-- VIEW 4: STATISTIK IMPOR PER MATA PELAJARAN
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_history_by_subject
WITH (security_invoker = true)
AS
SELECT
    h.subject_id,

    COUNT(*) AS total_imports,

    COALESCE(SUM(h.total_rows), 0) AS total_rows,

    COALESCE(SUM(h.successful_rows), 0) AS successful_rows,

    COALESCE(SUM(h.failed_rows), 0) AS failed_rows,

    COALESCE(SUM(h.skipped_rows), 0) AS skipped_rows,

    MAX(h.started_at) AS last_import_at

FROM public.exam_question_import_history h

GROUP BY h.subject_id;


-- =========================================================
-- VIEW 5: IMPOR YANG MEMILIKI KESALAHAN
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_history_errors
WITH (security_invoker = true)
AS
SELECT
    h.id,
    h.batch_id,
    h.subject_id,
    h.imported_by,
    h.file_name,
    h.total_rows,
    h.failed_rows,
    h.error_summary,
    h.import_status,
    h.started_at,
    h.completed_at

FROM public.exam_question_import_history h

WHERE
    h.failed_rows > 0
    OR h.import_status = 'failed'
    OR h.import_status = 'completed_with_errors';


-- =========================================================
-- VIEW PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE
public.v_question_import_history,
public.v_question_import_history_summary,
public.v_question_import_history_by_user,
public.v_question_import_history_by_subject,
public.v_question_import_history_errors
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
public.v_question_import_history,
public.v_question_import_history_summary,
public.v_question_import_history_by_user,
public.v_question_import_history_by_subject,
public.v_question_import_history_errors
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON VIEW public.v_question_import_history
IS 'Detail riwayat impor bank soal.';

COMMENT ON VIEW public.v_question_import_history_summary
IS 'Ringkasan seluruh aktivitas impor bank soal.';

COMMENT ON VIEW public.v_question_import_history_by_user
IS 'Statistik impor berdasarkan pengguna.';

COMMENT ON VIEW public.v_question_import_history_by_subject
IS 'Statistik impor berdasarkan mata pelajaran.';

COMMENT ON VIEW public.v_question_import_history_errors
IS 'Daftar aktivitas impor yang memiliki kesalahan.';
