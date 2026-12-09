
-- =========================================================
-- 072 - NOTIFICATION DELIVERY ANALYTICS
-- =========================================================

CREATE OR REPLACE VIEW
public.exam_question_notification_delivery_analytics
AS
SELECT
    COUNT(*) AS total_attempts,

    COUNT(*) FILTER (
        WHERE a.outcome = 'sent'
    ) AS successful_attempts,

    COUNT(*) FILTER (
        WHERE a.outcome = 'failed'
    ) AS failed_attempts,

    ROUND(
        100.0 * COUNT(*) FILTER (
            WHERE a.outcome = 'sent'
        ) / NULLIF(COUNT(*), 0),
        2
    ) AS success_rate_percent,

    ROUND(
        AVG(
            EXTRACT(
                EPOCH FROM (a.finished_at - a.started_at)
            )
        )::NUMERIC,
        2
    ) AS average_delivery_seconds,

    MAX(a.finished_at) AS last_attempt_at

FROM public.exam_question_notification_delivery_attempts a;


CREATE OR REPLACE VIEW
public.exam_question_notification_delivery_daily
AS
SELECT
    DATE_TRUNC('day', a.finished_at)::DATE AS delivery_date,

    COUNT(*) AS total_attempts,

    COUNT(*) FILTER (
        WHERE a.outcome = 'sent'
    ) AS successful_attempts,

    COUNT(*) FILTER (
        WHERE a.outcome = 'failed'
    ) AS failed_attempts

FROM public.exam_question_notification_delivery_attempts a
GROUP BY DATE_TRUNC('day', a.finished_at)::DATE;


REVOKE ALL ON
public.exam_question_notification_delivery_analytics
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON
public.exam_question_notification_delivery_daily
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
public.exam_question_notification_delivery_analytics
TO service_role;

GRANT SELECT ON
public.exam_question_notification_delivery_daily
TO service_role;


COMMENT ON VIEW
public.exam_question_notification_delivery_analytics
IS 'Overall notification delivery performance metrics.';

COMMENT ON VIEW
public.exam_question_notification_delivery_daily
IS 'Daily notification delivery attempt statistics.';

-- =========================================================
-- END OF MIGRATION 072
-- =========================================================
