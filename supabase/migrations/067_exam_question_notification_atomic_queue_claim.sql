
-- =========================================================
-- 067 - ATOMIC NOTIFICATION QUEUE CLAIM
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_pending_notification_deliveries(
    p_limit INTEGER DEFAULT 50
)
RETURNS SETOF public.exam_question_notification_delivery_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    RETURN QUERY
    WITH selected_queue AS (
        SELECT q.id
        FROM public.exam_question_notification_delivery_queue q
        WHERE q.delivery_status = 'pending'
          AND q.scheduled_at <= NOW()
          AND q.attempt_count < q.max_attempts
        ORDER BY q.scheduled_at, q.created_at
        LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.exam_question_notification_delivery_queue q
    SET
        delivery_status = 'processing',
        attempt_count = q.attempt_count + 1,
        processing_started_at = NOW(),
        updated_at = NOW()
    FROM selected_queue s
    WHERE q.id = s.id
    RETURNING q.*;
END;
$$;

REVOKE ALL ON FUNCTION
public.get_pending_notification_deliveries(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_pending_notification_deliveries(INTEGER)
TO service_role;

COMMENT ON FUNCTION
public.get_pending_notification_deliveries(INTEGER)
IS 'Atomically claims pending notification deliveries using row locks and SKIP LOCKED.';
