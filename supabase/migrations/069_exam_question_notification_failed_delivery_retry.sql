
-- =========================================================
-- 069 - FAILED NOTIFICATION DELIVERY RETRY
-- =========================================================

CREATE OR REPLACE FUNCTION
public.schedule_failed_notification_retries(
    p_limit INTEGER DEFAULT 100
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

    WITH retry_candidates AS (
        SELECT q.id
        FROM public.exam_question_notification_delivery_queue q
        WHERE q.delivery_status = 'failed'
          AND q.attempt_count < q.max_attempts
        ORDER BY q.updated_at
        LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.exam_question_notification_delivery_queue q
    SET
        delivery_status = 'pending',
        scheduled_at = NOW() +
            make_interval(
                mins => LEAST(
                    60,
                    CAST(
                        POWER(
                            2::NUMERIC,
                            GREATEST(q.attempt_count - 1, 0)
                        ) AS INTEGER
                    )
                )
            ),
        processing_started_at = NULL,
        updated_at = NOW()
    FROM retry_candidates r
    WHERE q.id = r.id;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION
public.schedule_failed_notification_retries(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.schedule_failed_notification_retries(INTEGER)
TO service_role;

COMMENT ON FUNCTION
public.schedule_failed_notification_retries(INTEGER)
IS 'Schedules eligible failed notification deliveries for retry with exponential backoff.';
