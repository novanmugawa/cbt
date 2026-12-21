
-- =========================================================
-- 073 - NOTIFICATION CLEANUP
-- =========================================================

CREATE OR REPLACE FUNCTION
public.cleanup_old_notification_delivery_data(
    p_retention_days INTEGER DEFAULT 180,
    p_batch_limit INTEGER DEFAULT 1000
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_deleted INTEGER := 0;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    IF p_retention_days IS NULL OR p_retention_days < 30 THEN
        RAISE EXCEPTION 'Retention period must be at least 30 days';
    END IF;

    IF p_batch_limit IS NULL OR p_batch_limit < 1 THEN
        RAISE EXCEPTION 'Batch limit must be at least 1';
    END IF;

    WITH old_rows AS (
        SELECT q.id
        FROM public.exam_question_notification_delivery_queue q
        WHERE (
            q.delivery_status = 'sent'
            AND q.sent_at < NOW() -
                make_interval(days => p_retention_days)
        )
        OR (
            q.delivery_status = 'failed'
            AND q.updated_at < NOW() -
                make_interval(days => p_retention_days)
        )
        ORDER BY q.updated_at
        LIMIT LEAST(p_batch_limit, 5000)
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.exam_question_notification_delivery_queue q
        USING old_rows o
        WHERE q.id = o.id
        RETURNING q.id
    )
    SELECT COUNT(*) INTO v_deleted
    FROM deleted;

    RETURN v_deleted;
END;
$$;


REVOKE ALL ON FUNCTION
public.cleanup_old_notification_delivery_data(INTEGER, INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.cleanup_old_notification_delivery_data(INTEGER, INTEGER)
TO service_role;


COMMENT ON FUNCTION
public.cleanup_old_notification_delivery_data(INTEGER, INTEGER)
IS 'Deletes old terminal delivery queue rows in batches. Delivery attempt audit rows are retained; queue_id is set to NULL when the queue row is purged. Pending and processing rows are retained.';

-- =========================================================
-- END OF MIGRATION 073
-- =========================================================
