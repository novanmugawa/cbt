
-- =========================================================
-- 066 - NOTIFICATION DELIVERY ATTEMPT LOG
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_notification_delivery_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    queue_id UUID NOT NULL
        REFERENCES public.exam_question_notification_delivery_queue(id)
        ON DELETE CASCADE,

    attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),

    outcome TEXT NOT NULL
        CHECK (outcome IN ('sent', 'failed')),

    error_message TEXT,

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_notification_delivery_attempt
        UNIQUE (queue_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS
idx_notification_delivery_attempts_queue
ON public.exam_question_notification_delivery_attempts
(queue_id, attempt_number DESC);


CREATE OR REPLACE FUNCTION
public.record_notification_delivery_attempt(
    p_queue_id UUID,
    p_outcome TEXT,
    p_error_message TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_queue RECORD;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    IF p_outcome NOT IN ('sent', 'failed') THEN
        RAISE EXCEPTION 'Invalid outcome';
    END IF;

    SELECT *
    INTO v_queue
    FROM public.exam_question_notification_delivery_queue
    WHERE id = p_queue_id
    FOR UPDATE;

    IF NOT FOUND OR v_queue.delivery_status <> 'processing' THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.exam_question_notification_delivery_attempts (
        queue_id,
        attempt_number,
        outcome,
        error_message,
        started_at,
        finished_at
    )
    VALUES (
        v_queue.id,
        v_queue.attempt_count,
        p_outcome,
        CASE
            WHEN p_outcome = 'failed'
            THEN LEFT(p_error_message, 2000)
            ELSE NULL
        END,
        COALESCE(v_queue.processing_started_at, NOW()),
        NOW()
    )
    ON CONFLICT (queue_id, attempt_number) DO NOTHING;

    UPDATE public.exam_question_notification_delivery_queue
    SET
        delivery_status = p_outcome,
        sent_at = CASE
            WHEN p_outcome = 'sent' THEN NOW()
            ELSE sent_at
        END,
        last_error = CASE
            WHEN p_outcome = 'failed'
                THEN LEFT(p_error_message, 2000)
            ELSE NULL
        END,
        updated_at = NOW()
    WHERE id = p_queue_id;

    RETURN TRUE;
END;
$$;

ALTER TABLE
public.exam_question_notification_delivery_attempts
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON
public.exam_question_notification_delivery_attempts
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON
public.exam_question_notification_delivery_attempts
TO service_role;

REVOKE ALL ON FUNCTION
public.record_notification_delivery_attempt(UUID, TEXT, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.record_notification_delivery_attempt(UUID, TEXT, TEXT)
TO service_role;

COMMENT ON TABLE
public.exam_question_notification_delivery_attempts
IS 'Audit log of notification delivery attempts.';
