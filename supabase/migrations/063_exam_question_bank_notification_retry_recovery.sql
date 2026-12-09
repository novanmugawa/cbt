
-- =========================================================
-- 063 - NOTIFICATION RETRY AND RECOVERY
-- =========================================================

-- 1. Tambahkan konfigurasi retry
ALTER TABLE public.exam_question_notification_delivery_queue
ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ;

ALTER TABLE public.exam_question_notification_delivery_queue
ADD COLUMN IF NOT EXISTS recovered_at TIMESTAMPTZ;


-- 2. Indeks antrean yang dapat dicoba ulang
CREATE INDEX IF NOT EXISTS
idx_notification_delivery_retry
ON public.exam_question_notification_delivery_queue (
    next_retry_at,
    updated_at
)
WHERE delivery_status = 'failed';


-- 3. Fungsi menjadwalkan ulang pengiriman gagal
CREATE OR REPLACE FUNCTION
public.retry_failed_notification_deliveries(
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

    WITH candidates AS (
        SELECT q.id
        FROM public.exam_question_notification_delivery_queue q
        WHERE q.delivery_status = 'failed'
          AND q.attempt_count < q.max_attempts
          AND (
              q.next_retry_at IS NULL
              OR q.next_retry_at <= NOW()
          )
        ORDER BY q.updated_at
        LIMIT LEAST(GREATEST(p_limit, 1), 500)
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.exam_question_notification_delivery_queue q
    SET
        delivery_status = 'pending',
        scheduled_at = NOW(),
        next_retry_at = NULL,
        processing_started_at = NULL,
        last_error = COALESCE(
            q.last_error,
            'Scheduled for retry'
        ),
        updated_at = NOW()
    FROM candidates c
    WHERE q.id = c.id;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$$;


-- 4. Fungsi memulihkan antrean yang macet
CREATE OR REPLACE FUNCTION
public.recover_stuck_notification_deliveries(
    p_stale_minutes INTEGER DEFAULT 10,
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

    IF p_stale_minutes < 1 THEN
        RAISE EXCEPTION 'Stale minutes must be positive';
    END IF;

    WITH candidates AS (
        SELECT q.id
        FROM public.exam_question_notification_delivery_queue q
        WHERE q.delivery_status = 'processing'
          AND q.processing_started_at <
              NOW() - make_interval(mins => p_stale_minutes)
        ORDER BY q.processing_started_at
        LIMIT LEAST(GREATEST(p_limit, 1), 500)
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.exam_question_notification_delivery_queue q
    SET
        delivery_status = CASE
            WHEN q.attempt_count >= q.max_attempts
                THEN 'failed'
            ELSE 'pending'
        END,

        scheduled_at = NOW(),
        processing_started_at = NULL,
        recovered_at = NOW(),

        last_error = LEFT(
            COALESCE(q.last_error || ' | ', '')
            || 'Recovered from stale processing state.',
            2000
        ),

        updated_at = NOW()

    FROM candidates c
    WHERE q.id = c.id;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$$;


-- 5. Batasi akses fungsi
REVOKE ALL ON FUNCTION
public.retry_failed_notification_deliveries(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.retry_failed_notification_deliveries(INTEGER)
TO service_role;

REVOKE ALL ON FUNCTION
public.recover_stuck_notification_deliveries(INTEGER, INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.recover_stuck_notification_deliveries(INTEGER, INTEGER)
TO service_role;


-- 6. Dokumentasi
COMMENT ON FUNCTION
public.retry_failed_notification_deliveries(INTEGER)
IS
'Reschedules eligible failed notification deliveries.';

COMMENT ON FUNCTION
public.recover_stuck_notification_deliveries(INTEGER, INTEGER)
IS
'Recovers notification deliveries stuck in processing state.';

-- =========================================================
-- END OF MIGRATION 063
-- =========================================================
