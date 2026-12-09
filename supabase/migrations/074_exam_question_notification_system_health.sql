
-- =========================================================
-- 074 - NOTIFICATION SYSTEM HEALTH
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_exam_question_notification_system_health()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_queue RECORD;
    v_delivery RECORD;
    v_health TEXT;
    v_messages JSONB := '[]'::JSONB;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    SELECT *
    INTO v_queue
    FROM public.exam_question_notification_queue_stats;

    SELECT *
    INTO v_delivery
    FROM public.exam_question_notification_delivery_analytics;

    IF v_queue.stale_processing_count > 0 THEN
        v_messages := v_messages ||
            jsonb_build_array(
                'There are stale notification jobs.'
            );
    END IF;

    IF v_queue.failed_count > 0 THEN
        v_messages := v_messages ||
            jsonb_build_array(
                'There are failed notification jobs.'
            );
    END IF;

    IF COALESCE(v_queue.pending_count, 0) > 1000 THEN
        v_messages := v_messages ||
            jsonb_build_array(
                'Pending notification queue exceeds 1000 jobs.'
            );
    END IF;

    v_health := CASE
        WHEN COALESCE(v_queue.stale_processing_count, 0) > 0
            THEN 'critical'
        WHEN COALESCE(v_queue.pending_count, 0) > 1000
            THEN 'critical'
        WHEN COALESCE(v_queue.failed_count, 0) > 0
            THEN 'warning'
        ELSE 'healthy'
    END;

    RETURN jsonb_build_object(
        'status', v_health,
        'checked_at', NOW(),
        'queue', jsonb_build_object(
            'total', v_queue.total_queue,
            'pending', v_queue.pending_count,
            'processing', v_queue.processing_count,
            'sent', v_queue.sent_count,
            'failed', v_queue.failed_count,
            'stale_processing', v_queue.stale_processing_count
        ),
        'delivery', jsonb_build_object(
            'total_attempts', v_delivery.total_attempts,
            'successful_attempts', v_delivery.successful_attempts,
            'failed_attempts', v_delivery.failed_attempts,
            'success_rate_percent', v_delivery.success_rate_percent,
            'average_delivery_seconds',
                v_delivery.average_delivery_seconds
        ),
        'messages', v_messages
    );
END;
$$;


REVOKE ALL ON FUNCTION
public.get_exam_question_notification_system_health()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_notification_system_health()
TO service_role;


COMMENT ON FUNCTION
public.get_exam_question_notification_system_health()
IS 'Returns an operational health report for the question import notification service.';

-- =========================================================
-- END OF MIGRATION 074
-- =========================================================
