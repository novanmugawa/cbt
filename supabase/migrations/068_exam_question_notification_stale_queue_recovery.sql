
-- =========================================================
-- 068 - STALE NOTIFICATION QUEUE RECOVERY
-- =========================================================

CREATE OR REPLACE FUNCTION
public.recover_stale_notification_deliveries(
    p_stale_minutes INTEGER DEFAULT 10
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_count INTEGER := 0;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    IF p_stale_minutes IS NULL OR p_stale_minutes < 1 THEN
        RAISE EXCEPTION 'p_stale_minutes must be at least 1';
    END IF;

    WITH stale AS (
        SELECT q.id
        FROM public.exam_question_notification_delivery_queue q
        WHERE q.delivery_status = 'processing'
          AND q.processing_started_at <
              NOW() - make_interval(mins => p_stale_minutes)
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.exam_question_notification_delivery_queue q
    SET
        delivery_status = CASE
            WHEN q.attempt_count >= q.max_attempts
                THEN 'failed'
            ELSE 'pending'
        END,
        scheduled_at = CASE
            WHEN q.attempt_count >= q.max_attempts
                THEN q.scheduled_at
            ELSE NOW() + INTERVAL '1 minute'
        END,
        last_error = LEFT(
            COALESCE(q.last_error || E'\n', '') ||
            'Recovered: worker did not finish processing before timeout.',
            2000
        ),
        processing_started_at = NULL,
        updated_at = NOW()
    FROM stale s
    WHERE q.id = s.id;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION
public.recover_stale_notification_deliveries(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.recover_stale_notification_deliveries(INTEGER)
TO service_role;

COMMENT ON FUNCTION
public.recover_stale_notification_deliveries(INTEGER)
IS 'Recovers notification queue rows stuck in processing state.';
