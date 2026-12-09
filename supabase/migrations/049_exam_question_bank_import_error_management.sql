
-- =========================================================
-- 049 EXAM QUESTION BANK IMPORT ERROR MANAGEMENT
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- =========================================================
-- TABLE: IMPORT ERROR DETAILS
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_import_errors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    history_id UUID NOT NULL
        REFERENCES public.exam_question_import_history(id)
        ON DELETE CASCADE,

    batch_id UUID
        REFERENCES public.exam_question_import_batches(id)
        ON DELETE SET NULL,

    item_id UUID
        REFERENCES public.exam_question_import_items(id)
        ON DELETE SET NULL,

    row_number INTEGER NOT NULL
        CHECK (row_number > 0),

    error_code VARCHAR(80) NOT NULL,

    error_category VARCHAR(50) NOT NULL
        CHECK (
            error_category IN (
                'missing_data',
                'invalid_format',
                'invalid_question',
                'invalid_option',
                'invalid_answer',
                'invalid_score',
                'duplicate',
                'system_error',
                'other'
            )
        ),

    error_message TEXT NOT NULL,

    column_name VARCHAR(100),

    raw_value TEXT,

    resolution_status VARCHAR(20) NOT NULL DEFAULT 'unresolved'
        CHECK (
            resolution_status IN (
                'unresolved',
                'corrected',
                'ignored'
            )
        ),

    resolution_note TEXT,

    resolved_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    resolved_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT import_error_resolution_check
    CHECK (
        (
            resolution_status = 'unresolved'
            AND resolved_at IS NULL
        )
        OR
        (
            resolution_status IN ('corrected', 'ignored')
            AND resolved_at IS NOT NULL
        )
    )
);

-- =========================================================
-- INDEX
-- =========================================================

CREATE INDEX IF NOT EXISTS
idx_question_import_errors_history
ON public.exam_question_import_errors(history_id);

CREATE INDEX IF NOT EXISTS
idx_question_import_errors_batch
ON public.exam_question_import_errors(batch_id);

CREATE INDEX IF NOT EXISTS
idx_question_import_errors_item
ON public.exam_question_import_errors(item_id);

CREATE INDEX IF NOT EXISTS
idx_question_import_errors_category
ON public.exam_question_import_errors(error_category);

CREATE INDEX IF NOT EXISTS
idx_question_import_errors_status
ON public.exam_question_import_errors(resolution_status);

CREATE INDEX IF NOT EXISTS
idx_question_import_errors_row
ON public.exam_question_import_errors(history_id, row_number);

-- =========================================================
-- SECURITY
-- =========================================================

ALTER TABLE public.exam_question_import_errors
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.exam_question_import_errors
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.exam_question_import_errors
TO service_role;

-- =========================================================
-- FUNCTION: RECORD IMPORT ERROR
-- =========================================================

CREATE OR REPLACE FUNCTION
public.record_question_import_error(
    p_history_id UUID,
    p_batch_id UUID,
    p_item_id UUID,
    p_row_number INTEGER,
    p_error_code TEXT,
    p_error_category TEXT,
    p_error_message TEXT,
    p_column_name TEXT DEFAULT NULL,
    p_raw_value TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_error_id UUID;
BEGIN
    IF p_row_number IS NULL OR p_row_number < 1 THEN
        RAISE EXCEPTION 'Nomor baris tidak valid';
    END IF;

    IF p_error_code IS NULL OR BTRIM(p_error_code) = '' THEN
        RAISE EXCEPTION 'Kode kesalahan wajib diisi';
    END IF;

    IF p_error_message IS NULL OR BTRIM(p_error_message) = '' THEN
        RAISE EXCEPTION 'Pesan kesalahan wajib diisi';
    END IF;

    IF p_error_category NOT IN (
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

    IF NOT EXISTS (
        SELECT 1
        FROM public.exam_question_import_history h
        WHERE h.id = p_history_id
    ) THEN
        RAISE EXCEPTION 'Riwayat impor tidak ditemukan';
    END IF;

    INSERT INTO public.exam_question_import_errors (
        history_id,
        batch_id,
        item_id,
        row_number,
        error_code,
        error_category,
        error_message,
        column_name,
        raw_value
    )
    VALUES (
        p_history_id,
        p_batch_id,
        p_item_id,
        p_row_number,
        LEFT(p_error_code, 80),
        p_error_category,
        LEFT(p_error_message, 5000),
        LEFT(p_column_name, 100),
        LEFT(p_raw_value, 2000)
    )
    RETURNING id INTO v_error_id;

    RETURN v_error_id;
END;
$$;

-- =========================================================
-- FUNCTION: RESOLVE IMPORT ERROR
-- =========================================================

CREATE OR REPLACE FUNCTION
public.resolve_question_import_error(
    p_error_id UUID,
    p_resolution_status TEXT,
    p_resolved_by UUID,
    p_resolution_note TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_resolution_status NOT IN ('corrected', 'ignored') THEN
        RAISE EXCEPTION 'Status penyelesaian tidak valid';
    END IF;

    IF p_resolved_by IS NULL THEN
        RAISE EXCEPTION 'Pengguna penyelesai wajib diisi';
    END IF;

    UPDATE public.exam_question_import_errors
    SET
        resolution_status = p_resolution_status,
        resolution_note = LEFT(p_resolution_note, 2000),
        resolved_by = p_resolved_by,
        resolved_at = NOW()
    WHERE
        id = p_error_id
        AND resolution_status = 'unresolved';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Kesalahan tidak ditemukan atau sudah diselesaikan';
    END IF;

    RETURN TRUE;
END;
$$;

-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.record_question_import_error(
    UUID, UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.record_question_import_error(
    UUID, UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT
)
TO service_role;

REVOKE ALL ON FUNCTION
public.resolve_question_import_error(
    UUID, TEXT, UUID, TEXT
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.resolve_question_import_error(
    UUID, TEXT, UUID, TEXT
)
TO service_role;

COMMENT ON TABLE public.exam_question_import_errors
IS 'Detail kesalahan pada setiap baris proses impor bank soal CBT ASTS.';
