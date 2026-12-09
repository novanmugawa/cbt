
-- =========================================================
-- 076 - NOTIFICATION ACCESS AUDIT
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_notification_access_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    actor_profile_id UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    queue_id UUID,

    action TEXT NOT NULL,

    details JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE INDEX IF NOT EXISTS
idx_notification_access_audit_actor
ON public.exam_question_notification_access_audit
(actor_profile_id, created_at DESC);


CREATE INDEX IF NOT EXISTS
idx_notification_access_audit_queue
ON public.exam_question_notification_access_audit
(queue_id, created_at DESC);


CREATE INDEX IF NOT EXISTS
idx_notification_access_audit_action
ON public.exam_question_notification_access_audit
(action, created_at DESC);


CREATE OR REPLACE FUNCTION
public.record_notification_access_audit(
    p_action TEXT,
    p_queue_id UUID DEFAULT NULL,
    p_details JSONB DEFAULT '{}'::JSONB,
    p_actor_profile_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id UUID;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    IF p_action IS NULL OR LENGTH(TRIM(p_action)) = 0 THEN
        RAISE EXCEPTION 'Action is required';
    END IF;

    INSERT INTO public.exam_question_notification_access_audit (
        actor_profile_id,
        queue_id,
        action,
        details
    )
    VALUES (
        p_actor_profile_id,
        p_queue_id,
        LEFT(TRIM(p_action), 100),
        COALESCE(p_details, '{}'::JSONB)
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;


ALTER TABLE
public.exam_question_notification_access_audit
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON
public.exam_question_notification_access_audit
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON
public.exam_question_notification_access_audit
TO service_role;


REVOKE ALL ON FUNCTION
public.record_notification_access_audit(TEXT, UUID, JSONB, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.record_notification_access_audit(TEXT, UUID, JSONB, UUID)
TO service_role;


COMMENT ON TABLE
public.exam_question_notification_access_audit
IS 'Audit trail for backend operations on notification delivery queues.';

-- =========================================================
-- END OF MIGRATION 076
-- =========================================================
