
-- =========================================================
-- 051 EXAM QUESTION BANK IMPORT ERROR EXPORT
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

CREATE OR REPLACE FUNCTION
public.export_question_import_errors(
    p_history_id UUID DEFAULT NULL,
    p_error_category TEXT DEFAULT NULL,
    p_resolution_status TEXT DEFAULT NULL,
    p_search TEXT DEFAULT NULL,
    p_limit INTEGER DEFAULT 1000,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    error_id UUID,
    history_id UUID,
    file_name TEXT,
    file_format TEXT,
    row_number INTEGER,
    column_name TEXT,
    error_code TEXT,
    error_category TEXT,
    error_message TEXT,
    raw_value TEXT,
    resolution_status TEXT,
    resolution_note TEXT,
    importer_name TEXT,
    resolver_name TEXT,
    created_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_error_category IS NOT NULL
       AND p_error_category NOT IN (
            'missing_data',
            'invalid_format',
            'invalid_question',
            'invalid_option',
            'invalid_answer',
            'invalid_score',
            'duplicate',
            'system_error',
            'other'
       ) THEN
        RAISE EXCEPTION 'Kategori kesalahan tidak valid';
    END IF;

    IF p_resolution_status IS NOT NULL
       AND p_resolution_status NOT IN (
            'unresolved',
            'corrected',
            'ignored'
       ) THEN
        RAISE EXCEPTION 'Status penyelesaian tidak valid';
    END IF;

    IF p_limit IS NOT NULL AND p_limit < 1 THEN
        RAISE EXCEPTION 'Limit harus lebih dari nol';
    END IF;

    IF p_offset IS NOT NULL AND p_offset < 0 THEN
        RAISE EXCEPTION 'Offset tidak boleh negatif';
    END IF;

    RETURN QUERY
    SELECT
        e.id AS error_id,
        e.history_id,
        h.file_name::TEXT,
        h.file_format::TEXT,
        e.row_number,
        e.column_name::TEXT,
        e.error_code::TEXT,
        e.error_category::TEXT,
        e.error_message::TEXT,
        e.raw_value::TEXT,
        e.resolution_status::TEXT,
        e.resolution_note::TEXT,

        COALESCE(
            importer.full_name,
            'Tidak diketahui'
        )::TEXT AS importer_name,

        COALESCE(
            resolver.full_name,
            'Belum diselesaikan'
        )::TEXT AS resolver_name,

        e.created_at,
        e.resolved_at

    FROM public.exam_question_import_errors e

    JOIN public.exam_question_import_history h
        ON h.id = e.history_id

    LEFT JOIN public.profiles importer
        ON importer.id = h.imported_by

    LEFT JOIN public.profiles resolver
        ON resolver.id = e.resolved_by

    WHERE
        (p_history_id IS NULL OR e.history_id = p_history_id)

        AND (
            p_error_category IS NULL
            OR e.error_category = p_error_category
        )

        AND (
            p_resolution_status IS NULL
            OR e.resolution_status = p_resolution_status
        )

        AND (
            p_search IS NULL
            OR BTRIM(p_search) = ''
            OR e.error_message ILIKE
                '%' || BTRIM(p_search) || '%'
            OR h.file_name ILIKE
                '%' || BTRIM(p_search) || '%'
            OR e.error_code ILIKE
                '%' || BTRIM(p_search) || '%'
        )

    ORDER BY
        e.created_at DESC,
        e.row_number ASC

    LIMIT LEAST(COALESCE(p_limit, 1000), 5000)
    OFFSET COALESCE(p_offset, 0);
END;
$$;

-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.export_question_import_errors(
    UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.export_question_import_errors(
    UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER
)
TO service_role;

COMMENT ON FUNCTION
public.export_question_import_errors(
    UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER
)
IS 'Mengambil laporan kesalahan impor bank soal untuk ekspor Excel melalui backend.';
