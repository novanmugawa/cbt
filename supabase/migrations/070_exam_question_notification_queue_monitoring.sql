
-- =========================================================
-- 070 - NOTIFICATION QUEUE MONITORING
-- =========================================================

-- 1. Indeks untuk monitoring antrean macet
CREATE INDEX IF NOT EXISTS
idx_notification_delivery_processing_started
ON public.exam_question_notification_delivery_queue
(processing_started_at)
WHERE delivery_status = 'processing';


-- 2. View statistik antrean
CREATE OR REPLACE VIEW
public.exam_question_notification_queue_stats
AS
SELECT
    COUNT(*) AS total_queue,

    COUNT(*) FILTER (
        WHERE delivery_status = 'pending'
    ) AS pending_count,

    COUNT(*) FILTER (
        WHERE delivery_status = 'processing'
    ) AS processing_count,

    COUNT(*) FILTER (
        WHERE delivery_status = 'sent'
    ) AS sent_count,

    COUNT(*) FILTER (
        WHERE delivery_status = 'failed'
    ) AS failed_count,

    COUNT(*) FILTER (
        WHERE delivery_status = 'processing'
          AND processing_started_at <
              NOW() - INTERVAL '10 minutes'
    ) AS stale_processing_count,

    COUNT(*) FILTER (
        WHERE delivery_status = 'pending'
          AND scheduled_at > NOW()
    ) AS scheduled_count,

    MAX(updated_at) AS last_activity_at

FROM public.exam_question_notification_delivery_queue;


-- 3. Fungsi pemeriksaan kesehatan antrean
CREATE OR REPLACE FUNCTION
public.get_notification_queue_health()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_stats RECORD;
    v_health TEXT;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    SELECT *
    INTO v_stats
    FROM public.exam_question_notification_queue_stats;

    v_health := CASE
        WHEN v_stats.stale_processing_count > 0
            THEN 'warning'
        WHEN v_stats.failed_count > 0
            THEN 'warning'
        ELSE 'healthy'
    END;

    RETURN jsonb_build_object(
        'health', v_health,
        'checked_at', NOW(),
        'total_queue', v_stats.total_queue,
        'pending', v_stats.pending_count,
        'processing', v_stats.processing_count,
        'sent', v_stats.sent_count,
        'failed', v_stats.failed_count,
        'stale_processing', v_stats.stale_processing_count,
        'scheduled', v_stats.scheduled_count,
        'last_activity_at', v_stats.last_activity_at
    );
END;
$$;


-- 4. Batasi akses view dan fungsi
REVOKE ALL ON
public.exam_question_notification_queue_stats
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
public.exam_question_notification_queue_stats
TO service_role;

REVOKE ALL ON FUNCTION
public.get_notification_queue_health()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_notification_queue_health()
TO service_role;


-- 5. Dokumentasi
COMMENT ON VIEW
public.exam_question_notification_queue_stats
IS 'Aggregated statistics for question import notification delivery queue.';

COMMENT ON FUNCTION
public.get_notification_queue_health()
IS 'Returns notification delivery queue health information for backend monitoring.';


-- =========================================================
-- END OF MIGRATION 070
-- =========================================================
