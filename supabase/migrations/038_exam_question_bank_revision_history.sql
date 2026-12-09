
-- ============================================================
-- 038 - EXAM QUESTION BANK REVISION HISTORY
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- ------------------------------------------------------------
-- 1. CREATE QUESTION REVISION HISTORY TABLE
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.question_revision_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    question_id UUID NOT NULL,

    subject_id UUID,

    revision_number INTEGER NOT NULL,

    action TEXT NOT NULL
        CHECK (
            action IN (
                'created',
                'updated',
                'activated',
                'deactivated',
                'deleted'
            )
        ),

    old_data JSONB,

    new_data JSONB,

    changed_by UUID,

    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    change_note TEXT,

    CONSTRAINT question_revision_number_positive
        CHECK (revision_number > 0)
);

CREATE INDEX IF NOT EXISTS
idx_question_revision_history_question
ON public.question_revision_history (
    question_id,
    revision_number DESC
);

CREATE INDEX IF NOT EXISTS
idx_question_revision_history_changed_at
ON public.question_revision_history (
    changed_at DESC
);

CREATE INDEX IF NOT EXISTS
idx_question_revision_history_actor
ON public.question_revision_history (
    changed_by
);


-- ------------------------------------------------------------
-- 2. ENABLE ROW LEVEL SECURITY
-- ------------------------------------------------------------

ALTER TABLE public.question_revision_history
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.question_revision_history
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.question_revision_history
TO service_role;


-- ------------------------------------------------------------
-- 3. RECORD QUESTION REVISION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_question_revision(
    p_question_id UUID,
    p_action TEXT,
    p_old_data JSONB,
    p_new_data JSONB,
    p_changed_by UUID,
    p_change_note TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_revision_number INTEGER;
    v_subject_id UUID;
    v_revision_id UUID;
BEGIN
    IF p_question_id IS NULL OR p_changed_by IS NULL THEN
        RAISE EXCEPTION 'ID soal dan pengguna wajib diisi';
    END IF;

    IF p_action NOT IN (
        'created',
        'updated',
        'activated',
        'deactivated',
        'deleted'
    ) THEN
        RAISE EXCEPTION 'Jenis perubahan tidak valid';
    END IF;

    -- Find latest revision number.
    SELECT COALESCE(MAX(h.revision_number), 0) + 1
    INTO v_revision_number
    FROM public.question_revision_history h
    WHERE h.question_id = p_question_id;

    -- Determine subject from current question or previous history.
    SELECT q.subject_id
    INTO v_subject_id
    FROM public.questions q
    WHERE q.id = p_question_id;

    IF v_subject_id IS NULL THEN
        SELECT h.subject_id
        INTO v_subject_id
        FROM public.question_revision_history h
        WHERE h.question_id = p_question_id
        ORDER BY h.revision_number DESC
        LIMIT 1;
    END IF;

    INSERT INTO public.question_revision_history (
        question_id,
        subject_id,
        revision_number,
        action,
        old_data,
        new_data,
        changed_by,
        change_note
    )
    VALUES (
        p_question_id,
        v_subject_id,
        v_revision_number,
        p_action,
        p_old_data,
        p_new_data,
        p_changed_by,
        p_change_note
    )
    RETURNING id INTO v_revision_id;

    RETURN v_revision_id;
END;
$$;


-- ------------------------------------------------------------
-- 4. AUTOMATIC REVISION TRIGGER
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.capture_question_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_action TEXT;
    v_old_data JSONB;
    v_new_data JSONB;
    v_actor UUID;
    v_question_id UUID;
BEGIN
    v_actor := auth.uid();

    IF TG_OP = 'INSERT' THEN
        v_action := 'created';
        v_old_data := NULL;
        v_new_data := TO_JSONB(NEW);
        v_question_id := NEW.id;

    ELSIF TG_OP = 'UPDATE' THEN
        v_old_data := TO_JSONB(OLD);
        v_new_data := TO_JSONB(NEW);
        v_question_id := NEW.id;

        IF OLD.is_active IS DISTINCT FROM NEW.is_active THEN
            IF NEW.is_active THEN
                v_action := 'activated';
            ELSE
                v_action := 'deactivated';
            END IF;
        ELSE
            v_action := 'updated';
        END IF;

    ELSIF TG_OP = 'DELETE' THEN
        v_action := 'deleted';
        v_old_data := TO_JSONB(OLD);
        v_new_data := NULL;
        v_question_id := OLD.id;
    END IF;

    INSERT INTO public.question_revision_history (
        question_id,
        subject_id,
        revision_number,
        action,
        old_data,
        new_data,
        changed_by
    )
    SELECT
        v_question_id,
        COALESCE(
            CASE WHEN TG_OP = 'DELETE' THEN OLD.subject_id
                 ELSE NEW.subject_id
            END,
            (
                SELECT MAX(h.subject_id)
                FROM public.question_revision_history h
                WHERE h.question_id = v_question_id
            )
        ),
        COALESCE(
            (
                SELECT MAX(h.revision_number) + 1
                FROM public.question_revision_history h
                WHERE h.question_id = v_question_id
            ),
            1
        ),
        v_action,
        v_old_data,
        v_new_data,
        v_actor;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;


DROP TRIGGER IF EXISTS trg_capture_question_revision
ON public.questions;

CREATE TRIGGER trg_capture_question_revision
AFTER INSERT OR UPDATE OR DELETE
ON public.questions
FOR EACH ROW
EXECUTE FUNCTION public.capture_question_revision();


-- ------------------------------------------------------------
-- 5. QUESTION REVISION HISTORY VIEW
-- ------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_question_revision_history
WITH (security_invoker = true)
AS
SELECT
    h.id,
    h.question_id,
    h.subject_id,
    h.revision_number,
    h.action,
    h.old_data,
    h.new_data,
    h.changed_by,
    p.full_name AS changed_by_name,
    h.changed_at,
    h.change_note
FROM public.question_revision_history h
LEFT JOIN public.profiles p
    ON p.id = h.changed_by;


-- ------------------------------------------------------------
-- 6. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.record_question_revision(
    UUID, TEXT, JSONB, JSONB, UUID, TEXT
)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.capture_question_revision()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.record_question_revision(
    UUID, TEXT, JSONB, JSONB, UUID, TEXT
)
TO service_role;

REVOKE ALL ON public.v_question_revision_history
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.v_question_revision_history
TO service_role;


-- ------------------------------------------------------------
-- 7. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON TABLE public.question_revision_history
IS 'Stores historical revisions of CBT question bank records.';

COMMENT ON VIEW public.v_question_revision_history
IS 'Question revision history with the name of the actor.';


-- ============================================================
-- END OF MIGRATION 038
-- ============================================================
