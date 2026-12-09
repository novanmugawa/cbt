
-- =========================================================
-- 061 - AUTOMATIC QUESTION IMPORT RETRY NOTIFICATIONS
-- =========================================================
-- Tujuan:
-- 1. Membuat notifikasi saat retry import dimulai.
-- 2. Membuat notifikasi saat retry berhasil.
-- 3. Membuat notifikasi saat retry selesai dengan error.
-- 4. Membuat notifikasi saat retry gagal.
-- 5. Mengirim notifikasi kepada pelaksana dan admin aktif.
-- 6. Mencegah notifikasi ganda menggunakan event_key.
--
-- Catatan:
-- Migration ini mengasumsikan tabel berikut sudah tersedia:
-- exam_question_import_retries
-- exam_question_import_notifications
-- profiles
--
-- =========================================================


-- 1. Kolom kunci untuk mencegah notifikasi ganda
ALTER TABLE public.exam_question_import_notifications
ADD COLUMN IF NOT EXISTS event_key TEXT;


-- 2. Indeks unik untuk event notifikasi
CREATE UNIQUE INDEX IF NOT EXISTS
uq_exam_import_notifications_event_key
ON public.exam_question_import_notifications (event_key)
WHERE event_key IS NOT NULL;


-- 3. Fungsi utama pembuat notifikasi otomatis
CREATE OR REPLACE FUNCTION
public.notify_question_import_retry_status(
    p_retry_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_retry RECORD;
    v_notification_type TEXT;
    v_title TEXT;
    v_message TEXT;
    v_severity TEXT;
    v_event_name TEXT;
    v_inserted INTEGER := 0;
BEGIN

    -- Ambil data retry
    SELECT
        r.id,
        r.history_id,
        r.retried_by,
        r.retry_status
    INTO v_retry
    FROM public.exam_question_import_retries r
    WHERE r.id = p_retry_id;

    IF NOT FOUND THEN
        RETURN 0;
    END IF;


    -- Tentukan jenis notifikasi berdasarkan status
    CASE v_retry.retry_status::TEXT

        WHEN 'processing' THEN
            v_notification_type := 'retry_started';
            v_event_name := 'started';
            v_title := 'Proses retry import dimulai';
            v_message := 'Sistem sedang mengulang proses import soal.';
            v_severity := 'info';

        WHEN 'completed' THEN
            v_notification_type := 'retry_completed';
            v_event_name := 'completed';
            v_title := 'Retry import berhasil';
            v_message := 'Proses retry import soal telah berhasil diselesaikan.';
            v_severity := 'success';

        WHEN 'completed_with_errors' THEN
            v_notification_type := 'retry_completed';
            v_event_name := 'completed_with_errors';
            v_title := 'Retry import selesai dengan error';
            v_message := 'Proses retry selesai, tetapi masih terdapat soal yang bermasalah.';
            v_severity := 'warning';

        WHEN 'failed' THEN
            v_notification_type := 'retry_failed';
            v_event_name := 'failed';
            v_title := 'Retry import gagal';
            v_message := 'Proses retry import soal tidak berhasil diselesaikan.';
            v_severity := 'error';

        ELSE
            RETURN 0;

    END CASE;


    -- Buat notifikasi untuk pelaksana dan seluruh admin aktif.
    -- UNION mencegah penerima yang sama masuk dua kali.
    INSERT INTO public.exam_question_import_notifications (
        recipient_profile_id,
        history_id,
        retry_id,
        notification_type,
        title,
        message,
        severity,
        notification_data,
        event_key,
        created_at
    )
    SELECT
        recipients.profile_id,
        v_retry.history_id,
        v_retry.id,
        v_notification_type,
        v_title,
        v_message,
        v_severity,
        jsonb_build_object(
            'retry_id', v_retry.id,
            'history_id', v_retry.history_id,
            'retry_status', v_retry.retry_status::TEXT,
            'event', v_event_name
        ),
        'retry:' || v_retry.id::TEXT
            || ':' || v_event_name
            || ':' || recipients.profile_id::TEXT,
        NOW()
    FROM (
        SELECT v_retry.retried_by AS profile_id
        WHERE v_retry.retried_by IS NOT NULL

        UNION

        SELECT p.id
        FROM public.profiles p
        WHERE p.is_active = TRUE
          AND p.role::TEXT = 'admin'
    ) AS recipients
    WHERE recipients.profile_id IS NOT NULL

    ON CONFLICT (event_key)
    WHERE event_key IS NOT NULL
    DO NOTHING;


    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    RETURN v_inserted;

END;
$$;


-- 4. Fungsi trigger otomatis
CREATE OR REPLACE FUNCTION
public.trg_notify_question_import_retry()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    -- Saat INSERT, proses retry baru dibuat.
    IF TG_OP = 'INSERT' THEN

        PERFORM public.notify_question_import_retry_status(
            NEW.id
        );

        RETURN NEW;

    END IF;


    -- Saat UPDATE, hanya proses jika status berubah.
    IF OLD.retry_status IS DISTINCT FROM NEW.retry_status THEN

        PERFORM public.notify_question_import_retry_status(
            NEW.id
        );

    END IF;

    RETURN NEW;

END;
$$;


-- 5. Pasang trigger pada tabel retry
DROP TRIGGER IF EXISTS
trg_auto_notify_question_import_retry
ON public.exam_question_import_retries;

CREATE TRIGGER
trg_auto_notify_question_import_retry
AFTER INSERT OR UPDATE
ON public.exam_question_import_retries
FOR EACH ROW
EXECUTE FUNCTION
public.trg_notify_question_import_retry();


-- 6. Batasi akses fungsi
REVOKE ALL ON FUNCTION
public.notify_question_import_retry_status(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.notify_question_import_retry_status(UUID)
TO service_role;


REVOKE ALL ON FUNCTION
public.trg_notify_question_import_retry()
FROM PUBLIC, anon, authenticated;


-- 7. Komentar dokumentasi
COMMENT ON FUNCTION
public.notify_question_import_retry_status(UUID)
IS
'Creates deduplicated notifications for question import retry status changes.';

COMMENT ON FUNCTION
public.trg_notify_question_import_retry()
IS
'Automatically creates notifications when an import retry is inserted or its status changes.';

COMMENT ON COLUMN
public.exam_question_import_notifications.event_key
IS
'Unique event identifier used to prevent duplicate retry notifications.';


-- =========================================================
-- END OF MIGRATION 061
-- =========================================================
