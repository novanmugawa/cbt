
-- =========================================================
-- 059 EXAM QUESTION BANK IMPORT RETRY NOTIFICATIONS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================


-- =========================================================
-- TABLE: IMPORT NOTIFICATIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_import_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    recipient_profile_id UUID
        REFERENCES public.profiles(id)
        ON DELETE CASCADE,

    history_id UUID
        REFERENCES public.exam_question_import_history(id)
        ON DELETE CASCADE,

    retry_id UUID
        REFERENCES public.exam_question_import_retries(id)
        ON DELETE SET NULL,

    notification_type TEXT NOT NULL,

    title VARCHAR(200) NOT NULL,

    message TEXT NOT NULL,

    severity TEXT NOT NULL DEFAULT 'info',

    notification_data JSONB NOT NULL DEFAULT '{}'::JSONB,

    is_read BOOLEAN NOT NULL DEFAULT FALSE,

    read_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT import_notification_type_check
        CHECK (
            notification_type IN (
                'import_started',
                'import_completed',
                'import_failed',
                'retry_started',
                'retry_completed',
                'retry_failed',
                'unresolved_errors',
                'system_warning'
            )
        ),

    CONSTRAINT import_notification_severity_check
        CHECK (
            severity IN ('info', 'success', 'warning', 'error')
        )
);


CREATE INDEX IF NOT EXISTS
idx_import_notifications_recipient
ON public.exam_question_import_notifications
(recipient_profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS
idx_import_notifications_unread
ON public.exam_question_import_notifications
(recipient_profile_id, is_read, created_at DESC)
WHERE is_read = FALSE;


-- =========================================================
-- SECURITY
-- =========================================================

ALTER TABLE public.exam_question_import_notifications
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
public.exam_question_import_notifications
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
public.exam_question_import_notifications
TO service_role;


-- =========================================================
-- FUNCTION 1: CREATE NOTIFICATION
-- =========================================================

CREATE OR REPLACE FUNCTION
public.create_question_import_notification(
    p_recipient_profile_id UUID,
    p_history_id UUID,
    p_retry_id UUID,
    p_notification_type TEXT,
    p_title TEXT,
    p_message TEXT,
    p_severity TEXT DEFAULT 'info',
    p_notification_data JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_notification_id UUID;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_notification_type NOT IN (
        'import_started',
        'import_completed',
        'import_failed',
        'retry_started',
        'retry_completed',
        'retry_failed',
        'unresolved_errors',
        'system_warning'
    ) THEN
        RAISE EXCEPTION 'Jenis notifikasi tidak valid';
    END IF;

    IF p_severity NOT IN (
        'info',
        'success',
        'warning',
        'error'
    ) THEN
        RAISE EXCEPTION 'Tingkat notifikasi tidak valid';
    END IF;

    IF p_title IS NULL
       OR LENGTH(TRIM(p_title)) = 0
       OR LENGTH(p_title) > 200 THEN
        RAISE EXCEPTION 'Judul notifikasi tidak valid';
    END IF;

    IF p_message IS NULL
       OR LENGTH(TRIM(p_message)) = 0 THEN
        RAISE EXCEPTION 'Pesan notifikasi wajib diisi';
    END IF;

    IF p_recipient_profile_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.profiles
           WHERE id = p_recipient_profile_id
             AND is_active = TRUE
       ) THEN
        RAISE EXCEPTION 'Penerima tidak ditemukan atau tidak aktif';
    END IF;

    INSERT INTO public.exam_question_import_notifications (
        recipient_profile_id,
        history_id,
        retry_id,
        notification_type,
        title,
        message,
        severity,
        notification_data
    )
    VALUES (
        p_recipient_profile_id,
        p_history_id,
        p_retry_id,
        p_notification_type,
        TRIM(p_title),
        TRIM(p_message),
        p_severity,
        COALESCE(p_notification_data, '{}'::JSONB)
    )
    RETURNING id INTO v_notification_id;

    RETURN v_notification_id;
END;
$$;


-- =========================================================
-- FUNCTION 2: MARK NOTIFICATION AS READ
-- =========================================================

CREATE OR REPLACE FUNCTION
public.mark_question_import_notification_read(
    p_notification_id UUID,
    p_recipient_profile_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_notification_id IS NULL
       OR p_recipient_profile_id IS NULL THEN
        RAISE EXCEPTION 'Parameter wajib diisi';
    END IF;

    UPDATE public.exam_question_import_notifications
    SET
        is_read = TRUE,
        read_at = NOW()
    WHERE id = p_notification_id
      AND recipient_profile_id = p_recipient_profile_id
      AND is_read = FALSE;

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RETURN v_updated > 0;
END;
$$;


-- =========================================================
-- FUNCTION 3: MARK ALL AS READ
-- =========================================================

CREATE OR REPLACE FUNCTION
public.mark_all_question_import_notifications_read(
    p_recipient_profile_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_recipient_profile_id IS NULL THEN
        RAISE EXCEPTION 'Penerima wajib diisi';
    END IF;

    UPDATE public.exam_question_import_notifications
    SET
        is_read = TRUE,
        read_at = NOW()
    WHERE recipient_profile_id = p_recipient_profile_id
      AND is_read = FALSE;

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RETURN v_updated;
END;
$$;


-- =========================================================
-- VIEW: NOTIFICATION INBOX
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_notification_inbox
WITH (security_invoker = true)
AS
SELECT
    n.id,
    n.recipient_profile_id,
    n.history_id,
    n.retry_id,
    n.notification_type,
    n.title,
    n.message,
    n.severity,
    n.notification_data,
    n.is_read,
    n.read_at,
    n.created_at,
    h.file_name

FROM public.exam_question_import_notifications n

LEFT JOIN public.exam_question_import_history h
    ON h.id = n.history_id;


-- =========================================================
-- VIEW: NOTIFICATION SUMMARY
-- =========================================================

CREATE OR REPLACE VIEW
public.v_question_import_notification_summary
WITH (security_invoker = true)
AS
SELECT
    recipient_profile_id,

    COUNT(*) AS total_notifications,

    COUNT(*) FILTER (
        WHERE is_read = FALSE
    ) AS unread_notifications,

    COUNT(*) FILTER (
        WHERE severity = 'error'
          AND is_read = FALSE
    ) AS unread_errors,

    COUNT(*) FILTER (
        WHERE severity = 'warning'
          AND is_read = FALSE
    ) AS unread_warnings,

    MAX(created_at) AS latest_notification

FROM public.exam_question_import_notifications

GROUP BY recipient_profile_id;


-- =========================================================
-- PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE
public.v_question_import_notification_inbox,
public.v_question_import_notification_summary
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
public.v_question_import_notification_inbox,
public.v_question_import_notification_summary
TO service_role;


REVOKE ALL ON FUNCTION
public.create_question_import_notification(
    UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, JSONB
)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.mark_question_import_notification_read(UUID, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.mark_all_question_import_notifications_read(UUID)
FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION
public.create_question_import_notification(
    UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, JSONB
)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.mark_question_import_notification_read(UUID, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.mark_all_question_import_notifications_read(UUID)
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON TABLE
public.exam_question_import_notifications
IS 'Kotak notifikasi untuk aktivitas impor dan retry bank soal.';

COMMENT ON FUNCTION
public.create_question_import_notification(
    UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, JSONB
)
IS 'Membuat notifikasi aktivitas impor soal untuk pengguna.';

COMMENT ON FUNCTION
public.mark_question_import_notification_read(UUID, UUID)
IS 'Menandai satu notifikasi sebagai telah dibaca.';

COMMENT ON FUNCTION
public.mark_all_question_import_notifications_read(UUID)
IS 'Menandai seluruh notifikasi pengguna sebagai telah dibaca.';
