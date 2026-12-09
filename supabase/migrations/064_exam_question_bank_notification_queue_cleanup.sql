
-- =========================================================
-- 064 - NOTIFICATION QUEUE CLEANUP
-- =========================================================

-- 1. Indeks untuk mempercepat pembersihan data lama
CREATE INDEX IF NOT EXISTS
idx_notification_delivery_cleanup
ON public.exam_question_notification_delivery_queue (
    delivery_status,
    updated_at
);


-- 2. Fungsi pembersihan antrean lama
CREATE OR REPLACE FUNCTION
public.cleanup_exam_question_notification_queue(
    p_sent_retention_days INTEGER DEFAULT 30,
    p_failed_retention_days INTEGER DEFAULT 90,
    p_limit INTEGER DEFAULT 1000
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

    IF p_sent_retention_days < 1
       OR p_failed_retention_days < 1 THEN
        RAISE EXCEPTION 'Retention days must be positive';
    END IF;

    WITH candidates AS (
        SELECT q.id
        FROM public.exam_question_notification_delivery_queue q
        WHERE
            (
                q.delivery_status = 'sent'
                AND q.sent_at <
                    NOW() - make_interval(
                        days => p_sent_retention_days
                    )
            )
            OR
            (
                q.delivery_status = 'failed'
                AND q.attempt_count >= q.max_attempts
                AND q.updated_at <
                    NOW() - make_interval(
                        days => p_failed_retention_days
                    )
            )
        ORDER BY q.updated_at
        LIMIT LEAST(GREATEST(p_limit, 1), 5000)
        FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.exam_question_notification_delivery_queue q
    USING candidates c
    WHERE q.id = c.id;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RETURN v_deleted;
END;
$$;


-- 3. Batasi akses fungsi
REVOKE ALL ON FUNCTION
public.cleanup_exam_question_notification_queue(INTEGER, INTEGER, INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.cleanup_exam_question_notification_queue(INTEGER, INTEGER, INTEGER)
TO service_role;


-- 4. Dokumentasi
COMMENT ON FUNCTION
public.cleanup_exam_question_notification_queue(INTEGER, INTEGER, INTEGER)
IS
'Deletes old sent and permanently failed notification queue records in controlled batches. Pending and processing records are preserved.';


-- =========================================================
-- END OF MIGRATION 064
-- =========================================================
