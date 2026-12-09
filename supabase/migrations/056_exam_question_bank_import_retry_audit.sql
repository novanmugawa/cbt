
-- =========================================================
-- 056 EXAM QUESTION BANK IMPORT RETRY AUDIT
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- =========================================================
-- TABLE: RETRY AUDIT LOGS
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_import_retry_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    retry_id UUID NOT NULL
        REFERENCES public.exam_question_import_retries(id)
        ON DELETE RESTRICT,

    history_id UUID NOT NULL
        REFERENCES public.exam_question_import_history(id)
        ON DELETE RESTRICT,

    batch_id UUID NOT NULL
        REFERENCES public.exam_question_import_batches(id)
        ON DELETE RESTRICT,

    actor_profile_id UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    action TEXT NOT NULL,

    previous_status TEXT,
    new_status TEXT,

    total_items INTEGER NOT NULL DEFAULT 0,
    successful_items INTEGER NOT NULL DEFAULT 0,
    failed_items INTEGER NOT NULL DEFAULT 0,

    details JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT retry_audit_action_check
        CHECK (
            action IN (
                'created',
                'started',
                'validated',
                'committed',
                'completed',
                'failed',
                'cancelled'
            )
        ),

    CONSTRAINT retry_audit_counts_check
        CHECK (
            total_items >= 0
            AND successful_items >= 0
            AND failed_items >= 0
        )
);

CREATE INDEX IF NOT EXISTS
idx_retry_audit_retry_id
ON public.exam_question_import_retry_audit(retry_id);

CREATE INDEX IF NOT EXISTS
idx_retry_audit_history_id
ON public.exam_question_import_retry_audit(history_id);

CREATE INDEX IF NOT EXISTS
idx_retry_audit_actor
ON public.exam_question_import_retry_audit(actor_profile_id);

CREATE INDEX IF NOT EXISTS
idx_retry_audit_created_at
ON public.exam_question_import_retry_audit(created_at DESC);


-- =========================================================
-- ENABLE RLS
-- =========================================================

ALTER TABLE public.exam_question_import_retry_audit
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
public.exam_question_import_retry_audit
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
public.exam_question_import_retry_audit
TO service_role;


-- =========================================================
-- FUNCTION: RECORD RETRY AUDIT
-- =========================================================

CREATE OR REPLACE FUNCTION
public.record_question_import_retry_audit(
    p_retry_id UUID,
    p_actor_profile_id UUID,
    p_action TEXT,
    p_previous_status TEXT DEFAULT NULL,
    p_new_status TEXT DEFAULT NULL,
    p_total_items INTEGER DEFAULT 0,
    p_successful_items INTEGER DEFAULT 0,
    p_failed_items INTEGER DEFAULT 0,
    p_details JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_retry RECORD;
    v_audit_id UUID;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_retry_id IS NULL THEN
        RAISE EXCEPTION 'Retry ID wajib diisi';
    END IF;

    IF p_action NOT IN (
        'created',
        'started',
        'validated',
        'committed',
        'completed',
        'failed',
        'cancelled'
    ) THEN
        RAISE EXCEPTION 'Jenis aktivitas audit tidak valid';
    END IF;

    IF p_total_items < 0
       OR p_successful_items < 0
       OR p_failed_items < 0 THEN
        RAISE EXCEPTION 'Jumlah item tidak boleh negatif';
    END IF;

    SELECT *
    INTO v_retry
    FROM public.exam_question_import_retries
    WHERE id = p_retry_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data retry tidak ditemukan';
    END IF;

    INSERT INTO public.exam_question_import_retry_audit (
        retry_id,
        history_id,
        batch_id,
        actor_profile_id,
        action,
        previous_status,
        new_status,
        total_items,
        successful_items,
        failed_items,
        details
    )
    VALUES (
        v_retry.id,
        v_retry.history_id,
        v_retry.batch_id,
        p_actor_profile_id,
        p_action,
        p_previous_status,
        p_new_status,
        p_total_items,
        p_successful_items,
        p_failed_items,
        COALESCE(p_details, '{}'::JSONB)
    )
    RETURNING id INTO v_audit_id;

    RETURN v_audit_id;
END;
$$;


-- =========================================================
-- VIEW: RETRY AUDIT HISTORY
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_audit
WITH (security_invoker = true)
AS
SELECT
    a.id,
    a.retry_id,
    a.history_id,
    a.batch_id,
    a.actor_profile_id,

    COALESCE(
        p.full_name,
        'Pengguna tidak tersedia'
    ) AS actor_name,

    a.action,
    a.previous_status,
    a.new_status,
    a.total_items,
    a.successful_items,
    a.failed_items,
    a.details,
    a.created_at,

    h.file_name

FROM public.exam_question_import_retry_audit a

LEFT JOIN public.profiles p
    ON p.id = a.actor_profile_id

LEFT JOIN public.exam_question_import_history h
    ON h.id = a.history_id;


-- =========================================================
-- VIEW: RETRY AUDIT SUMMARY
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_retry_audit_summary
WITH (security_invoker = true)
AS
SELECT
    COUNT(*) AS total_activities,

    COUNT(*) FILTER (
        WHERE action = 'created'
    ) AS created_count,

    COUNT(*) FILTER (
        WHERE action = 'started'
    ) AS started_count,

    COUNT(*) FILTER (
        WHERE action = 'completed'
    ) AS completed_count,

    COUNT(*) FILTER (
        WHERE action = 'failed'
    ) AS failed_count,

    COUNT(DISTINCT retry_id) AS unique_retries,

    COUNT(DISTINCT actor_profile_id) AS active_actors,

    MAX(created_at) AS last_activity

FROM public.exam_question_import_retry_audit;


-- =========================================================
-- VIEW PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE
public.v_question_import_retry_audit,
public.v_question_import_retry_audit_summary
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
public.v_question_import_retry_audit,
public.v_question_import_retry_audit_summary
TO service_role;


-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.record_question_import_retry_audit(
    UUID,
    UUID,
    TEXT,
    TEXT,
    TEXT,
    INTEGER,
    INTEGER,
    INTEGER,
    JSONB
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.record_question_import_retry_audit(
    UUID,
    UUID,
    TEXT,
    TEXT,
    TEXT,
    INTEGER,
    INTEGER,
    INTEGER,
    JSONB
)
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON TABLE
public.exam_question_import_retry_audit
IS 'Catatan audit aktivitas percobaan ulang impor soal.';

COMMENT ON FUNCTION
public.record_question_import_retry_audit(
    UUID, UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, JSONB
)
IS 'Mencatat aktivitas retry impor soal ke audit log.';
