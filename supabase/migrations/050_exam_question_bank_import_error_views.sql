
-- =========================================================
-- 050 EXAM QUESTION BANK IMPORT ERROR VIEWS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- =========================================================
-- VIEW 1: DETAIL KESALAHAN IMPOR
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_error_details
WITH (security_invoker = true)
AS
SELECT
    e.id,
    e.history_id,
    e.batch_id,
    e.item_id,
    e.row_number,
    e.error_code,
    e.error_category,
    e.error_message,
    e.column_name,
    e.raw_value,
    e.resolution_status,
    e.resolution_note,
    e.resolved_by,
    e.resolved_at,
    e.created_at,

    h.file_name,
    h.file_format,
    h.subject_id,
    h.imported_by,

    COALESCE(
        importer.full_name,
        'Tidak diketahui'
    ) AS importer_name,

    COALESCE(
        resolver.full_name,
        'Belum diselesaikan'
    ) AS resolver_name

FROM public.exam_question_import_errors e

JOIN public.exam_question_import_history h
    ON h.id = e.history_id

LEFT JOIN public.profiles importer
    ON importer.id = h.imported_by

LEFT JOIN public.profiles resolver
    ON resolver.id = e.resolved_by;


-- =========================================================
-- VIEW 2: RINGKASAN KESALAHAN
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_error_summary
WITH (security_invoker = true)
AS
SELECT
    COUNT(*) AS total_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'unresolved'
    ) AS unresolved_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'corrected'
    ) AS corrected_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'ignored'
    ) AS ignored_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'missing_data'
    ) AS missing_data_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'invalid_format'
    ) AS invalid_format_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'invalid_question'
    ) AS invalid_question_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'invalid_option'
    ) AS invalid_option_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'invalid_answer'
    ) AS invalid_answer_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'invalid_score'
    ) AS invalid_score_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'duplicate'
    ) AS duplicate_errors,

    COUNT(*) FILTER (
        WHERE error_category = 'system_error'
    ) AS system_errors

FROM public.exam_question_import_errors;


-- =========================================================
-- VIEW 3: KESALAHAN BERDASARKAN KATEGORI
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_errors_by_category
WITH (security_invoker = true)
AS
SELECT
    error_category,
    COUNT(*) AS total_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'unresolved'
    ) AS unresolved_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'corrected'
    ) AS corrected_errors,

    COUNT(*) FILTER (
        WHERE resolution_status = 'ignored'
    ) AS ignored_errors

FROM public.exam_question_import_errors

GROUP BY error_category;


-- =========================================================
-- VIEW 4: KESALAHAN PER FILE IMPOR
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_errors_by_file
WITH (security_invoker = true)
AS
SELECT
    h.id AS history_id,
    h.file_name,
    h.file_format,
    h.subject_id,
    h.imported_by,

    COUNT(e.id) AS total_errors,

    COUNT(e.id) FILTER (
        WHERE e.resolution_status = 'unresolved'
    ) AS unresolved_errors,

    COUNT(e.id) FILTER (
        WHERE e.resolution_status = 'corrected'
    ) AS corrected_errors,

    COUNT(e.id) FILTER (
        WHERE e.resolution_status = 'ignored'
    ) AS ignored_errors,

    MAX(e.created_at) AS last_error_at

FROM public.exam_question_import_history h

LEFT JOIN public.exam_question_import_errors e
    ON e.history_id = h.id

GROUP BY
    h.id,
    h.file_name,
    h.file_format,
    h.subject_id,
    h.imported_by;


-- =========================================================
-- VIEW 5: KESALAHAN YANG BELUM DISELESAIKAN
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_unresolved_errors
WITH (security_invoker = true)
AS
SELECT
    e.id,
    e.history_id,
    e.row_number,
    e.error_code,
    e.error_category,
    e.error_message,
    e.column_name,
    e.raw_value,
    e.created_at,
    h.file_name,
    h.subject_id,
    h.imported_by

FROM public.exam_question_import_errors e

JOIN public.exam_question_import_history h
    ON h.id = e.history_id

WHERE e.resolution_status = 'unresolved';


-- =========================================================
-- VIEW PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE
public.v_question_import_error_details,
public.v_question_import_error_summary,
public.v_question_import_errors_by_category,
public.v_question_import_errors_by_file,
public.v_question_import_unresolved_errors
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
public.v_question_import_error_details,
public.v_question_import_error_summary,
public.v_question_import_errors_by_category,
public.v_question_import_errors_by_file,
public.v_question_import_unresolved_errors
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON VIEW public.v_question_import_error_details
IS 'Detail kesalahan impor per baris dan kolom.';

COMMENT ON VIEW public.v_question_import_error_summary
IS 'Ringkasan seluruh kesalahan impor.';

COMMENT ON VIEW public.v_question_import_errors_by_category
IS 'Statistik kesalahan berdasarkan kategori.';

COMMENT ON VIEW public.v_question_import_errors_by_file
IS 'Statistik kesalahan berdasarkan file impor.';

COMMENT ON VIEW public.v_question_import_unresolved_errors
IS 'Daftar kesalahan impor yang belum diselesaikan.';
