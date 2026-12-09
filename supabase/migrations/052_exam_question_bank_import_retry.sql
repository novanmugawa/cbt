
-- =========================================================
-- 052 EXAM QUESTION BANK IMPORT RETRY
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- =========================================================
-- TABLE: IMPORT RETRY HISTORY
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_import_retries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    history_id UUID NOT NULL
        REFERENCES public.exam_question_import_history(id)
        ON DELETE CASCADE,

    batch_id UUID
        REFERENCES public.exam_question_import_batches(id)
        ON DELETE SET NULL,

    retried_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    retry_number INTEGER NOT NULL DEFAULT 1
        CHECK (retry_number > 0),

    total_items INTEGER NOT NULL DEFAULT 0
        CHECK (total_items >= 0),

    successful_items INTEGER NOT NULL DEFAULT 0
        CHECK (successful_items >= 0),

    failed_items INTEGER NOT NULL DEFAULT 0
        CHECK (failed_items >= 0),

    retry_status VARCHAR(30) NOT NULL DEFAULT 'processing'
        CHECK (
            retry_status IN (
                'processing',
                'completed',
                'completed_with_errors',
                'failed',
                'cancelled'
            )
        ),

    error_summary JSONB NOT NULL DEFAULT '[]'::JSONB,

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT retry_item_count_check
    CHECK (
        successful_items + failed_items <= total_items
    ),

    CONSTRAINT retry_completion_check
    CHECK (
        completed_at IS NULL
        OR completed_at >= started_at
    ),

    CONSTRAINT retry_history_number_unique
    UNIQUE (history_id, retry_number)
);

-- =========================================================
-- INDEX
-- =========================================================

CREATE INDEX IF NOT EXISTS
idx_question_import_retries_history
ON public.exam_question_import_retries(history_id);

CREATE INDEX IF NOT EXISTS
idx_question_import_retries_batch
ON public.exam_question_import_retries(batch_id);

CREATE INDEX IF NOT EXISTS
idx_question_import_retries_status
ON public.exam_question_import_retries(retry_status);

CREATE INDEX IF NOT EXISTS
idx_question_import_retries_created
ON public.exam_question_import_retries(created_at DESC);

-- =========================================================
-- SECURITY
-- =========================================================

ALTER TABLE public.exam_question_import_retries
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.exam_question_import_retries
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.exam_question_import_retries
TO service_role;

-- =========================================================
-- FUNCTION: CREATE RETRY SESSION
-- =========================================================

CREATE OR REPLACE FUNCTION
public.create_question_import_retry(
    p_history_id UUID,
    p_batch_id UUID,
    p_retried_by UUID,
    p_total_items INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_retry_id UUID;
    v_retry_number INTEGER;
BEGIN
    IF p_history_id IS NULL THEN
        RAISE EXCEPTION 'ID riwayat impor wajib diisi';
    END IF;

    IF p_total_items IS NULL OR p_total_items < 1 THEN
        RAISE EXCEPTION 'Jumlah soal untuk retry tidak valid';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.exam_question_import_history h
        WHERE h.id = p_history_id
    ) THEN
        RAISE EXCEPTION 'Riwayat impor tidak ditemukan';
    END IF;

    PERFORM 1
    FROM public.exam_question_import_history h
    WHERE h.id = p_history_id
    FOR UPDATE;

    SELECT COALESCE(MAX(r.retry_number), 0) + 1
    INTO v_retry_number
    FROM public.exam_question_import_retries r
    WHERE r.history_id = p_history_id;

    INSERT INTO public.exam_question_import_retries (
        history_id,
        batch_id,
        retried_by,
        retry_number,
        total_items,
        retry_status
    )
    VALUES (
        p_history_id,
        p_batch_id,
        p_retried_by,
        v_retry_number,
        p_total_items,
        'processing'
    )
    RETURNING id INTO v_retry_id;

    RETURN v_retry_id;
END;
$$;

-- =========================================================
-- FUNCTION: COMPLETE RETRY SESSION
-- =========================================================

CREATE OR REPLACE FUNCTION
public.complete_question_import_retry(
    p_retry_id UUID,
    p_successful_items INTEGER,
    p_failed_items INTEGER,
    p_error_summary JSONB DEFAULT '[]'::JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_total_items INTEGER;
BEGIN
    IF p_successful_items IS NULL
       OR p_failed_items IS NULL
       OR p_successful_items < 0
       OR p_failed_items < 0 THEN
        RAISE EXCEPTION 'Jumlah hasil retry tidak valid';
    END IF;

    SELECT total_items
    INTO v_total_items
    FROM public.exam_question_import_retries
    WHERE id = p_retry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data retry tidak ditemukan';
    END IF;

    IF p_successful_items + p_failed_items > v_total_items THEN
        RAISE EXCEPTION 'Jumlah hasil melebihi total soal retry';
    END IF;

    UPDATE public.exam_question_import_retries
    SET
        successful_items = p_successful_items,
        failed_items = p_failed_items,
        error_summary = COALESCE(p_error_summary, '[]'::JSONB),
        retry_status = CASE
            WHEN p_failed_items = 0 THEN 'completed'
            ELSE 'completed_with_errors'
        END,
        completed_at = NOW()
    WHERE id = p_retry_id;

    RETURN TRUE;
END;
$$;

-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.create_question_import_retry(
    UUID, UUID, UUID, INTEGER
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.create_question_import_retry(
    UUID, UUID, UUID, INTEGER
)
TO service_role;

REVOKE ALL ON FUNCTION
public.complete_question_import_retry(
    UUID, INTEGER, INTEGER, JSONB
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.complete_question_import_retry(
    UUID, INTEGER, INTEGER, JSONB
)
TO service_role;

COMMENT ON TABLE public.exam_question_import_retries
IS 'Riwayat percobaan ulang impor soal yang sebelumnya gagal.';
