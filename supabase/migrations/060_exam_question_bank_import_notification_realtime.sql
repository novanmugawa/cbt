
-- =========================================================
-- 060 EXAM QUESTION BANK IMPORT NOTIFICATION REALTIME
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================


-- =========================================================
-- INDEXES FOR NOTIFICATION DELIVERY
-- =========================================================

CREATE INDEX IF NOT EXISTS
idx_import_notifications_delivery
ON public.exam_question_import_notifications
(
    recipient_profile_id,
    is_read,
    created_at DESC
);

CREATE INDEX IF NOT EXISTS
idx_import_notifications_type
ON public.exam_question_import_notifications
(
    notification_type,
    created_at DESC
);


-- =========================================================
-- FUNCTION 1: GET NOTIFICATION INBOX
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_question_import_notification_inbox(
    p_recipient_profile_id UUID,
    p_limit INTEGER DEFAULT 30,
    p_offset INTEGER DEFAULT 0,
    p_unread_only BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_notifications JSONB;
    v_total INTEGER;
    v_unread INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_recipient_profile_id IS NULL THEN
        RAISE EXCEPTION 'Penerima wajib diisi';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
        RAISE EXCEPTION 'Limit harus antara 1 sampai 100';
    END IF;

    IF p_offset IS NULL OR p_offset < 0 THEN
        RAISE EXCEPTION 'Offset tidak valid';
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_total
    FROM public.exam_question_import_notifications n
    WHERE n.recipient_profile_id = p_recipient_profile_id
      AND (
          NOT p_unread_only
          OR n.is_read = FALSE
      );

    SELECT COUNT(*)::INTEGER
    INTO v_unread
    FROM public.exam_question_import_notifications n
    WHERE n.recipient_profile_id = p_recipient_profile_id
      AND n.is_read = FALSE;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', x.id,
                'notification_type', x.notification_type,
                'title', x.title,
                'message', x.message,
                'severity', x.severity,
                'history_id', x.history_id,
                'retry_id', x.retry_id,
                'file_name', x.file_name,
                'notification_data', x.notification_data,
                'is_read', x.is_read,
                'read_at', x.read_at,
                'created_at', x.created_at
            )
            ORDER BY x.created_at DESC
        ),
        '[]'::JSONB
    )
    INTO v_notifications
    FROM (
        SELECT
            n.*,
            h.file_name
        FROM public.exam_question_import_notifications n
        LEFT JOIN public.exam_question_import_history h
            ON h.id = n.history_id
        WHERE n.recipient_profile_id = p_recipient_profile_id
          AND (
              NOT p_unread_only
              OR n.is_read = FALSE
          )
        ORDER BY n.created_at DESC
        LIMIT p_limit
        OFFSET p_offset
    ) x;

    RETURN jsonb_build_object(
        'success', TRUE,
        'total', v_total,
        'unread', v_unread,
        'limit', p_limit,
        'offset', p_offset,
        'notifications', v_notifications
    );
END;
$$;


-- =========================================================
-- FUNCTION 2: GET UNREAD NOTIFICATION COUNT
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_question_import_unread_notification_count(
    p_recipient_profile_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_count INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_recipient_profile_id IS NULL THEN
        RAISE EXCEPTION 'Penerima wajib diisi';
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_count
    FROM public.exam_question_import_notifications
    WHERE recipient_profile_id = p_recipient_profile_id
      AND is_read = FALSE;

    RETURN v_count;
END;
$$;


-- =========================================================
-- FUNCTION 3: DELETE OLD NOTIFICATIONS
-- Backend maintenance only.
-- =========================================================

CREATE OR REPLACE FUNCTION
public.cleanup_question_import_notifications(
    p_days INTEGER DEFAULT 180,
    p_limit INTEGER DEFAULT 1000
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_deleted INTEGER;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Akses ditolak';
    END IF;

    IF p_days IS NULL OR p_days < 30 OR p_days > 3650 THEN
        RAISE EXCEPTION 'Retensi harus antara 30 dan 3650 hari';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10000 THEN
        RAISE EXCEPTION 'Limit harus antara 1 sampai 10000';
    END IF;

    WITH old_notifications AS (
        SELECT id
        FROM public.exam_question_import_notifications
        WHERE is_read = TRUE
          AND created_at < NOW() - make_interval(days => p_days)
        ORDER BY created_at
        LIMIT p_limit
        FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.exam_question_import_notifications n
    USING old_notifications o
    WHERE n.id = o.id;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RETURN v_deleted;
END;
$$;


-- =========================================================
-- ENABLE SUPABASE REALTIME
-- =========================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_publication
        WHERE pubname = 'supabase_realtime'
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename =
                  'exam_question_import_notifications'
        ) THEN
            ALTER PUBLICATION supabase_realtime
            ADD TABLE public.exam_question_import_notifications;
        END IF;
    END IF;
END;
$$;


-- =========================================================
-- FUNCTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
public.get_question_import_notification_inbox(
    UUID, INTEGER, INTEGER, BOOLEAN
)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_question_import_unread_notification_count(UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.cleanup_question_import_notifications(INTEGER, INTEGER)
FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION
public.get_question_import_notification_inbox(
    UUID, INTEGER, INTEGER, BOOLEAN
)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.get_question_import_unread_notification_count(UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.cleanup_question_import_notifications(INTEGER, INTEGER)
TO service_role;


-- =========================================================
-- DOCUMENTATION
-- =========================================================

COMMENT ON FUNCTION
public.get_question_import_notification_inbox(
    UUID, INTEGER, INTEGER, BOOLEAN
)
IS 'Mengambil daftar notifikasi impor soal untuk dashboard.';

COMMENT ON FUNCTION
public.get_question_import_unread_notification_count(UUID)
IS 'Menghitung notifikasi impor soal yang belum dibaca.';

COMMENT ON FUNCTION
public.cleanup_question_import_notifications(INTEGER, INTEGER)
IS 'Menghapus notifikasi lama yang telah dibaca.';
