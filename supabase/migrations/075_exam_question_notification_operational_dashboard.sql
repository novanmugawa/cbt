
-- =========================================================
-- 075 - NOTIFICATION OPERATIONAL DASHBOARD
-- =========================================================

CREATE OR REPLACE VIEW
public.exam_question_notification_operational_dashboard
AS
SELECT
    NOW() AS generated_at,

    n.total_notifications,
    n.notifications_last_24_hours,
    n.notifications_last_7_days,
    n.info_count,
    n.success_count,
    n.warning_count,
    n.error_count,

    q.total_queue,
    q.pending_count,
    q.processing_count,
    q.sent_count,
    q.failed_count,
    q.stale_processing_count,
    q.scheduled_count,
    q.last_activity_at,

    d.total_attempts,
    d.successful_attempts,
    d.failed_attempts,
    d.success_rate_percent,
    d.average_delivery_seconds,
    d.last_attempt_at

FROM public.exam_question_notification_dashboard_summary n
CROSS JOIN public.exam_question_notification_queue_stats q
CROSS JOIN public.exam_question_notification_delivery_analytics d;


-- Fungsi dashboard dalam format JSON
CREATE OR REPLACE FUNCTION
public.get_exam_question_notification_dashboard()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_dashboard RECORD;
    v_health JSONB;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    SELECT *
    INTO v_dashboard
    FROM public.exam_question_notification_operational_dashboard;

    v_health :=
        public.get_exam_question_notification_system_health();

    RETURN jsonb_build_object(
        'generated_at', NOW(),

        'notifications', jsonb_build_object(
            'total', v_dashboard.total_notifications,
            'last_24_hours',
                v_dashboard.notifications_last_24_hours,
            'last_7_days',
                v_dashboard.notifications_last_7_days,
            'info', v_dashboard.info_count,
            'success', v_dashboard.success_count,
            'warning', v_dashboard.warning_count,
            'error', v_dashboard.error_count
        ),

        'queue', jsonb_build_object(
            'total', v_dashboard.total_queue,
            'pending', v_dashboard.pending_count,
            'processing', v_dashboard.processing_count,
            'sent', v_dashboard.sent_count,
            'failed', v_dashboard.failed_count,
            'stale_processing',
                v_dashboard.stale_processing_count,
            'scheduled', v_dashboard.scheduled_count,
            'last_activity_at',
                v_dashboard.last_activity_at
        ),

        'delivery', jsonb_build_object(
            'total_attempts', v_dashboard.total_attempts,
            'successful', v_dashboard.successful_attempts,
            'failed', v_dashboard.failed_attempts,
            'success_rate_percent',
                v_dashboard.success_rate_percent,
            'average_delivery_seconds',
                v_dashboard.average_delivery_seconds,
            'last_attempt_at',
                v_dashboard.last_attempt_at
        ),

        'health', v_health
    );
END;
$$;


REVOKE ALL ON
public.exam_question_notification_operational_dashboard
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
public.exam_question_notification_operational_dashboard
TO service_role;


REVOKE ALL ON FUNCTION
public.get_exam_question_notification_dashboard()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_notification_dashboard()
TO service_role;


COMMENT ON VIEW
public.exam_question_notification_operational_dashboard
IS 'Combined operational dashboard data for question import notifications.';

COMMENT ON FUNCTION
public.get_exam_question_notification_dashboard()
IS 'Returns notification, delivery, queue, and health metrics as JSON.';


-- =========================================================
-- END OF MIGRATION 075
-- =========================================================
