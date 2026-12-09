
-- =========================================================
-- 062 - NOTIFICATION DELIVERY QUEUE
-- =========================================================
-- Tujuan:
-- 1. Membuat antrean pengiriman notifikasi.
-- 2. Mencatat notifikasi yang perlu diproses backend.
-- 3. Mendukung retry pengiriman.
-- 4. Mencegah antrean ganda.
-- 5. Membatasi akses hanya untuk backend.
-- =========================================================


-- 1. Membuat tabel antrean notifikasi
CREATE TABLE IF NOT EXISTS
public.exam_question_notification_delivery_queue (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID NOT NULL,

    recipient_profile_id UUID NOT NULL
        REFERENCES public.profiles(id)
        ON DELETE CASCADE,

    delivery_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            delivery_status IN (
                'pending',
                'processing',
                'sent',
                'failed'
            )
        ),

    attempt_count INTEGER NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),

    max_attempts INTEGER NOT NULL DEFAULT 5
        CHECK (max_attempts > 0),

    last_error TEXT,

    scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    processing_started_at TIMESTAMPTZ,

    sent_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_notification_delivery
        UNIQUE (notification_id, recipient_profile_id)

);


-- 2. Indeks antrean
CREATE INDEX IF NOT EXISTS
idx_notification_delivery_pending
ON public.exam_question_notification_delivery_queue (
    scheduled_at,
    created_at
)
WHERE delivery_status = 'pending';


CREATE INDEX IF NOT EXISTS
idx_notification_delivery_recipient
ON public.exam_question_notification_delivery_queue (
    recipient_profile_id,
    created_at DESC
);


CREATE INDEX IF NOT EXISTS
idx_notification_delivery_failed
ON public.exam_question_notification_delivery_queue (
    updated_at DESC
)
WHERE delivery_status = 'failed';


-- 3. Fungsi memasukkan notifikasi ke antrean
CREATE OR REPLACE FUNCTION
public.enqueue_exam_question_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    -- Notifikasi tanpa penerima tidak dimasukkan
    -- ke antrean pengiriman individual.
    IF NEW.recipient_profile_id IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO
    public.exam_question_notification_delivery_queue (
        notification_id,
        recipient_profile_id
    )
    VALUES (
        NEW.id,
        NEW.recipient_profile_id
    )
    ON CONFLICT (
        notification_id,
        recipient_profile_id
    )
    DO NOTHING;

    RETURN NEW;

END;
$$;


-- 4. Trigger otomatis pada tabel notifikasi
DROP TRIGGER IF EXISTS
trg_enqueue_exam_question_notification
ON public.exam_question_import_notifications;

CREATE TRIGGER
trg_enqueue_exam_question_notification
AFTER INSERT
ON public.exam_question_import_notifications
FOR EACH ROW
EXECUTE FUNCTION
public.enqueue_exam_question_notification();


-- 5. Fungsi mengambil antrean yang siap diproses
CREATE OR REPLACE FUNCTION
public.get_pending_notification_deliveries(
    p_limit INTEGER DEFAULT 50
)
RETURNS SETOF public.exam_question_notification_delivery_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    RETURN QUERY
    SELECT q.*
    FROM public.exam_question_notification_delivery_queue q
    WHERE q.delivery_status = 'pending'
      AND q.scheduled_at <= NOW()
      AND q.attempt_count < q.max_attempts
    ORDER BY q.scheduled_at, q.created_at
    LIMIT LEAST(GREATEST(p_limit, 1), 200);

END;
$$;


-- 6. Fungsi memperbarui status pengiriman
CREATE OR REPLACE FUNCTION
public.update_notification_delivery_status(
    p_queue_id UUID,
    p_status TEXT,
    p_error TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated INTEGER;
BEGIN

    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    IF p_status NOT IN ('processing', 'sent', 'failed') THEN
        RAISE EXCEPTION 'Invalid delivery status';
    END IF;

    UPDATE public.exam_question_notification_delivery_queue
    SET
        delivery_status = p_status,

        attempt_count = CASE
            WHEN p_status = 'processing'
                THEN attempt_count + 1
            ELSE attempt_count
        END,

        processing_started_at = CASE
            WHEN p_status = 'processing'
                THEN NOW()
            ELSE processing_started_at
        END,

        sent_at = CASE
            WHEN p_status = 'sent'
                THEN NOW()
            ELSE sent_at
        END,

        last_error = CASE
            WHEN p_status = 'failed'
                THEN LEFT(p_error, 2000)
            WHEN p_status = 'sent'
                THEN NULL
            ELSE last_error
        END,

        updated_at = NOW()

    WHERE id = p_queue_id
      AND (
          delivery_status = 'pending'
          OR (
              delivery_status = 'processing'
              AND p_status IN ('sent', 'failed')
          )
          OR (
              delivery_status = 'failed'
              AND p_status = 'processing'
              AND attempt_count < max_attempts
          )
      );

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RETURN v_updated > 0;

END;
$$;


-- 7. Aktifkan RLS
ALTER TABLE
public.exam_question_notification_delivery_queue
ENABLE ROW LEVEL SECURITY;


-- 8. Batasi akses tabel
REVOKE ALL ON TABLE
public.exam_question_notification_delivery_queue
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
public.exam_question_notification_delivery_queue
TO service_role;


-- 9. Batasi akses fungsi
REVOKE ALL ON FUNCTION
public.enqueue_exam_question_notification()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_pending_notification_deliveries(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_pending_notification_deliveries(INTEGER)
TO service_role;

REVOKE ALL ON FUNCTION
public.update_notification_delivery_status(UUID, TEXT, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.update_notification_delivery_status(UUID, TEXT, TEXT)
TO service_role;


-- 10. Dokumentasi
COMMENT ON TABLE
public.exam_question_notification_delivery_queue
IS
'Backend delivery queue for question import notifications.';

COMMENT ON FUNCTION
public.get_pending_notification_deliveries(INTEGER)
IS
'Returns pending notification delivery records for the service backend.';

COMMENT ON FUNCTION
public.update_notification_delivery_status(UUID, TEXT, TEXT)
IS
'Updates notification delivery status and retry counters.';


-- =========================================================
-- END OF MIGRATION 062
-- =========================================================
