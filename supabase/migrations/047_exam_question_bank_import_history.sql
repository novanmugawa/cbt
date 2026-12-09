
-- =========================================================
-- 047 EXAM QUESTION BANK IMPORT HISTORY
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_import_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    batch_id UUID
        REFERENCES public.exam_question_import_batches(id)
        ON DELETE SET NULL,

    subject_id UUID
        REFERENCES public.subjects(id)
        ON DELETE SET NULL,

    imported_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    file_name VARCHAR(255) NOT NULL,

    file_format VARCHAR(20)
        CHECK (file_format IN ('xlsx', 'csv', 'docx', 'txt')),

    total_rows INTEGER NOT NULL DEFAULT 0
        CHECK (total_rows >= 0),

    successful_rows INTEGER NOT NULL DEFAULT 0
        CHECK (successful_rows >= 0),

    failed_rows INTEGER NOT NULL DEFAULT 0
        CHECK (failed_rows >= 0),

    skipped_rows INTEGER NOT NULL DEFAULT 0
        CHECK (skipped_rows >= 0),

    import_status VARCHAR(30) NOT NULL DEFAULT 'processing'
        CHECK (
            import_status IN (
                'processing',
                'completed',
                'completed_with_errors',
                'failed',
                'cancelled'
            )
        ),

    error_summary JSONB NOT NULL DEFAULT '[]'::JSONB,

    import_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT import_history_count_check
    CHECK (
        successful_rows + failed_rows + skipped_rows <= total_rows
    ),

    CONSTRAINT import_history_completion_check
    CHECK (
        completed_at IS NULL
        OR completed_at >= started_at
    )
);

-- =========================================================
-- INDEX
-- =========================================================

CREATE INDEX IF NOT EXISTS
idx_question_import_history_subject
ON public.exam_question_import_history(subject_id);

CREATE INDEX IF NOT EXISTS
idx_question_import_history_user
ON public.exam_question_import_history(imported_by);

CREATE INDEX IF NOT EXISTS
idx_question_import_history_status
ON public.exam_question_import_history(import_status);

CREATE INDEX IF NOT EXISTS
idx_question_import_history_started
ON public.exam_question_import_history(started_at DESC);

CREATE INDEX IF NOT EXISTS
idx_question_import_history_batch
ON public.exam_question_import_history(batch_id);

-- =========================================================
-- SECURITY
-- =========================================================

ALTER TABLE public.exam_question_import_history
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.exam_question_import_history
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.exam_question_import_history
TO service_role;

-- =========================================================
-- FUNCTION: CREATE IMPORT HISTORY
-- =========================================================

CREATE OR REPLACE FUNCTION
public.create_question_import_history(
    p_batch_id UUID,
    p_subject_id UUID,
    p_imported_by UUID,
    p_file_name TEXT,
    p_file_format TEXT,
    p_total_rows INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_history_id UUID;
BEGIN
    IF p_file_name IS NULL OR BTRIM(p_file_name) = '' THEN
        RAISE EXCEPTION 'Nama file wajib diisi';
    END IF;

    IF p_file_format NOT IN ('xlsx', 'csv', 'docx', 'txt') THEN
        RAISE EXCEPTION 'Format file tidak didukung';
    END IF;

    IF p_total_rows IS NULL OR p_total_rows < 0 THEN
        RAISE EXCEPTION 'Jumlah baris tidak valid';
    END IF;

    INSERT INTO public.exam_question_import_history (
        batch_id,
        subject_id,
        imported_by,
        file_name,
        file_format,
        total_rows,
        import_status
    )
    VALUES (
        p_batch_id,
        p_subject_id,
        p_imported_by,
        LEFT(p_file_name, 255),
        p_file_format,
        p_total_rows,
        'processing'
    )
    RETURNING id INTO v_history_id;

    RETURN v_history_id;
END;
$$;

-- =========================================================
-- FUNCTION: UPDATE IMPORT HISTORY
-- =========================================================

CREATE OR REPLACE FUNCTION
public.update_question_import_history(
    p_history_id UUID,
    p_successful_rows INTEGER,
    p_failed_rows INTEGER,
    p_skipped_rows INTEGER,
    p_import_status TEXT,
    p_error_summary JSONB DEFAULT '[]'::JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_total_rows INTEGER;
BEGIN
    IF p_successful_rows < 0
       OR p_failed_rows < 0
       OR p_skipped_rows < 0 THEN
        RAISE EXCEPTION 'Jumlah hasil impor tidak boleh negatif';
    END IF;

    IF p_import_status NOT IN (
        'processing',
        'completed',
        'completed_with_errors',
        'failed',
        'cancelled'
    ) THEN
        RAISE EXCEPTION 'Status impor tidak valid';
    END IF;

    SELECT total_rows
    INTO v_total_rows
    FROM public.exam_question_import_history
    WHERE id = p_history_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Riwayat impor tidak ditemukan';
    END IF;

    IF p_successful_rows + p_failed_rows + p_skipped_rows
       > v_total_rows THEN
        RAISE EXCEPTION 'Jumlah hasil melebihi total baris impor';
    END IF;

    UPDATE public.exam_question_import_history
    SET
        successful_rows = p_successful_rows,
        failed_rows = p_failed_rows,
        skipped_rows = p_skipped_rows,
        import_status = p_import_status,
        error_summary = COALESCE(p_error_summary, '[]'::JSONB),
        completed_at = CASE
            WHEN p_import_status = 'processing' THEN NULL
            ELSE NOW()
        END
    WHERE id = p_history_id;

    RETURN TRUE;
END;
$$;

-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.create_question_import_history(
    UUID, UUID, UUID, TEXT, TEXT, INTEGER
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.create_question_import_history(
    UUID, UUID, UUID, TEXT, TEXT, INTEGER
)
TO service_role;

REVOKE ALL ON FUNCTION
public.update_question_import_history(
    UUID, INTEGER, INTEGER, INTEGER, TEXT, JSONB
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.update_question_import_history(
    UUID, INTEGER, INTEGER, INTEGER, TEXT, JSONB
)
TO service_role;

COMMENT ON TABLE public.exam_question_import_history
IS 'Riwayat aktivitas impor bank soal CBT ASTS.';
