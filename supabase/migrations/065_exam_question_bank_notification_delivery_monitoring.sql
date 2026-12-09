
-- =========================================================
-- 065 - NOTIFICATION DELIVERY MONITORING
-- =========================================================

-- 1. Fungsi statistik antrean notifikasi
CREATE OR REPLACE FUNCTION
public.get_exam_question_notification_delivery_stats()
RETURNS TABLE (
    total_pending BIGINT,
    total_processing BIGINT,
    total_sent BIGINT,
    total_failed BIGINT,
    total_permanently_failed BIGINT,
    total_retry_eligible BIGINT,
    oldest_pending_minutes NUMERIC,
    last_success_at TIMESTAMPTZ,
    last_failure_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    RETURN QUERY
    SELECT
        COUNT(*) FILTER (
            WHERE q.delivery_status = 'pending'
        ),

        COUNT(*) FILTER (
            WHERE q.delivery_status = 'processing'
        ),

        COUNT(*) FILTER (
            WHERE q.delivery_status = 'sent'
        ),

        COUNT(*) FILTER (
            WHERE q.delivery_status = 'failed'
        ),

        COUNT(*) FILTER (
            WHERE q.delivery_status = 'failed'
              AND q.attempt_count >= q.max_attempts
        ),

        COUNT(*) FILTER (
            WHERE q.delivery_status = 'failed'
              AND q.attempt_count < q.max_attempts
        ),

        COALESCE(
            MAX(
                EXTRACT(
                    EPOCH FROM (NOW() - q.created_at)
                ) / 60
            ) FILTER (
                WHERE q.delivery_status = 'pending'
            ),
            0
        ),

        MAX(q.sent_at) FILTER (
            WHERE q.delivery_status = 'sent'
        ),

        MAX(q.updated_at) FILTER (
            WHERE q.delivery_status = 'failed'
        )

    FROM public.exam_question_notification_delivery_queue q;
END;
$$;


-- 2. Fungsi mengambil daftar antrean bermasalah
CREATE OR REPLACE FUNCTION
public.get_exam_question_notification_delivery_errors(
    p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
    queue_id UUID,
    notification_id UUID,
    recipient_profile_id UUID,
    delivery_status TEXT,
    attempt_count INTEGER,
    max_attempts INTEGER,
    last_error TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    RETURN QUERY
    SELECT
        q.id,
        q.notification_id,
        q.recipient_profile_id,
        q.delivery_status,
        q.attempt_count,
        q.max_attempts,
        q.last_error,
        q.created_at,
        q.updated_at
    FROM public.exam_question_notification_delivery_queue q
    WHERE q.delivery_status = 'failed'
    ORDER BY q.updated_at DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 200);
END;
$$;


-- 3. Batasi akses fungsi statistik
REVOKE ALL ON FUNCTION
public.get_exam_question_notification_delivery_stats()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_notification_delivery_stats()
TO service_role;


-- 4. Batasi akses fungsi daftar error
REVOKE ALL ON FUNCTION
public.get_exam_question_notification_delivery_errors(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_notification_delivery_errors(INTEGER)
TO service_role;


-- 5. Dokumentasi
COMMENT ON FUNCTION
public.get_exam_question_notification_delivery_stats()
IS
'Returns notification delivery queue statistics for backend monitoring.';

COMMENT ON FUNCTION
public.get_exam_question_notification_delivery_errors(INTEGER)
IS
'Returns recent failed notification deliveries for backend troubleshooting.';


-- =========================================================
-- END OF MIGRATION 065
-- =========================================================
