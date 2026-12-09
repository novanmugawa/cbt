
-- =========================================================
-- 071 - NOTIFICATION DASHBOARD SUMMARY
-- =========================================================

CREATE OR REPLACE VIEW
public.exam_question_notification_dashboard_summary
AS
SELECT
    COUNT(*) AS total_notifications,

    COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '24 hours'
    ) AS notifications_last_24_hours,

    COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '7 days'
    ) AS notifications_last_7_days,

    COUNT(*) FILTER (
        WHERE severity::TEXT = 'info'
    ) AS info_count,

    COUNT(*) FILTER (
        WHERE severity::TEXT = 'success'
    ) AS success_count,

    COUNT(*) FILTER (
        WHERE severity::TEXT = 'warning'
    ) AS warning_count,

    COUNT(*) FILTER (
        WHERE severity::TEXT = 'error'
    ) AS error_count

FROM public.exam_question_import_notifications;


CREATE OR REPLACE VIEW
public.exam_question_notification_type_summary
AS
SELECT
    notification_type::TEXT AS notification_type,
    severity::TEXT AS severity,
    COUNT(*) AS notification_count,
    MAX(created_at) AS last_notification_at
FROM public.exam_question_import_notifications
GROUP BY notification_type, severity;


REVOKE ALL ON
public.exam_question_notification_dashboard_summary
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON
public.exam_question_notification_type_summary
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
public.exam_question_notification_dashboard_summary
TO service_role;

GRANT SELECT ON
public.exam_question_notification_type_summary
TO service_role;


COMMENT ON VIEW
public.exam_question_notification_dashboard_summary
IS 'Global summary of question import notifications.';

COMMENT ON VIEW
public.exam_question_notification_type_summary
IS 'Notification counts grouped by type and severity.';

-- =========================================================
-- END OF MIGRATION 071
-- =========================================================
