
-- ============================================================
-- 039 - EXAM QUESTION OPTION REVISION HISTORY
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- ------------------------------------------------------------
-- 1. CREATE OPTION REVISION HISTORY TABLE
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.question_option_revision_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    option_id UUID NOT NULL,
    question_id UUID NOT NULL,
    subject_id UUID,

    revision_number INTEGER NOT NULL,

    action TEXT NOT NULL CHECK (
        action IN (
            'created',
            'updated',
            'correct_answer_changed',
            'deleted'
        )
    ),

    old_data JSONB,
    new_data JSONB,

    changed_by UUID,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT option_revision_number_positive
        CHECK (revision_number > 0)
);

CREATE INDEX IF NOT EXISTS
idx_option_revision_question
ON public.question_option_revision_history (
    question_id,
    revision_number DESC
);

CREATE INDEX IF NOT EXISTS
idx_option_revision_option
ON public.question_option_revision_history (
    option_id,
    revision_number DESC
);

CREATE INDEX IF NOT EXISTS
idx_option_revision_changed_at
ON public.question_option_revision_history (
    changed_at DESC
);


-- ------------------------------------------------------------
-- 2. ENABLE SECURITY
-- ------------------------------------------------------------

ALTER TABLE public.question_option_revision_history
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
public.question_option_revision_history
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
public.question_option_revision_history
TO service_role;


-- ------------------------------------------------------------
-- 3. CAPTURE OPTION CHANGES
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.capture_question_option_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_action TEXT;
    v_option_id UUID;
    v_question_id UUID;
    v_subject_id UUID;
    v_old_data JSONB;
    v_new_data JSONB;
    v_actor UUID;
    v_revision_number INTEGER;
BEGIN
    v_actor := auth.uid();

    IF TG_OP = 'INSERT' THEN
        v_action := 'created';
        v_option_id := NEW.id;
        v_question_id := NEW.question_id;
        v_new_data := TO_JSONB(NEW);

    ELSIF TG_OP = 'UPDATE' THEN
        v_option_id := NEW.id;
        v_question_id := NEW.question_id;
        v_old_data := TO_JSONB(OLD);
        v_new_data := TO_JSONB(NEW);

        IF OLD.is_correct IS DISTINCT FROM NEW.is_correct THEN
            v_action := 'correct_answer_changed';
        ELSE
            v_action := 'updated';
        END IF;

    ELSIF TG_OP = 'DELETE' THEN
        v_action := 'deleted';
        v_option_id := OLD.id;
        v_question_id := OLD.question_id;
        v_old_data := TO_JSONB(OLD);
    END IF;

    SELECT q.subject_id
    INTO v_subject_id
    FROM public.questions q
    WHERE q.id = v_question_id;

    IF v_subject_id IS NULL THEN
        SELECT h.subject_id
        INTO v_subject_id
        FROM public.question_option_revision_history h
        WHERE h.question_id = v_question_id
        ORDER BY h.revision_number DESC
        LIMIT 1;
    END IF;

    SELECT COALESCE(MAX(h.revision_number), 0) + 1
    INTO v_revision_number
    FROM public.question_option_revision_history h
    WHERE h.option_id = v_option_id;

    INSERT INTO public.question_option_revision_history (
        option_id,
        question_id,
        subject_id,
        revision_number,
        action,
        old_data,
        new_data,
        changed_by
    )
    VALUES (
        v_option_id,
        v_question_id,
        v_subject_id,
        v_revision_number,
        v_action,
        v_old_data,
        v_new_data,
        v_actor
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;


-- ------------------------------------------------------------
-- 4. CREATE TRIGGER
-- ------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_capture_question_option_revision
ON public.question_options;

CREATE TRIGGER trg_capture_question_option_revision
AFTER INSERT OR UPDATE OR DELETE
ON public.question_options
FOR EACH ROW
EXECUTE FUNCTION public.capture_question_option_revision();


-- ------------------------------------------------------------
-- 5. OPTION REVISION HISTORY VIEW
-- ------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_question_option_revision_history
WITH (security_invoker = true)
AS
SELECT
    h.id,
    h.option_id,
    h.question_id,
    h.subject_id,
    h.revision_number,
    h.action,
    h.old_data,
    h.new_data,
    h.changed_by,
    p.full_name AS changed_by_name,
    h.changed_at
FROM public.question_option_revision_history h
LEFT JOIN public.profiles p
    ON p.id = h.changed_by;


-- ------------------------------------------------------------
-- 6. PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.capture_question_option_revision()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.capture_question_option_revision()
TO service_role;

REVOKE ALL ON public.v_question_option_revision_history
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.v_question_option_revision_history
TO service_role;


-- ------------------------------------------------------------
-- 7. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON TABLE public.question_option_revision_history
IS 'Historical changes to question options and answer keys.';

COMMENT ON FUNCTION public.capture_question_option_revision()
IS 'Automatically records INSERT, UPDATE and DELETE changes to question options.';


-- ============================================================
-- END OF MIGRATION 039
-- ============================================================
