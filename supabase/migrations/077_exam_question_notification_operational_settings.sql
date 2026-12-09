
-- =========================================================
-- 077 - NOTIFICATION OPERATIONAL SETTINGS
-- =========================================================

CREATE TABLE IF NOT EXISTS
public.exam_question_notification_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    setting_key TEXT NOT NULL UNIQUE,

    setting_value JSONB NOT NULL,

    description TEXT,

    updated_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


INSERT INTO public.exam_question_notification_settings (
    setting_key,
    setting_value,
    description
)
VALUES
(
    'notification_enabled',
    'true'::JSONB,
    'Enable or disable notification processing.'
),
(
    'delivery_batch_size',
    '50'::JSONB,
    'Maximum notification jobs claimed per worker batch.'
),
(
    'delivery_max_attempts',
    '5'::JSONB,
    'Default maximum delivery attempts.'
),
(
    'delivery_stale_minutes',
    '10'::JSONB,
    'Minutes before a processing job is considered stale.'
),
(
    'delivery_retention_days',
    '180'::JSONB,
    'Retention period for completed delivery queue records.'
),
(
    'delivery_retry_enabled',
    'true'::JSONB,
    'Enable automatic retry of failed notification jobs.'
)
ON CONFLICT (setting_key) DO NOTHING;


CREATE INDEX IF NOT EXISTS
idx_notification_settings_updated
ON public.exam_question_notification_settings
(updated_at DESC);


CREATE OR REPLACE FUNCTION
public.get_exam_question_notification_settings()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_settings JSONB;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    SELECT COALESCE(
        jsonb_object_agg(setting_key, setting_value),
        '{}'::JSONB
    )
    INTO v_settings
    FROM public.exam_question_notification_settings;

    RETURN v_settings;
END;
$$;


ALTER TABLE
public.exam_question_notification_settings
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON
public.exam_question_notification_settings
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
public.exam_question_notification_settings
TO service_role;


REVOKE ALL ON FUNCTION
public.get_exam_question_notification_settings()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_notification_settings()
TO service_role;


COMMENT ON TABLE
public.exam_question_notification_settings
IS 'Operational configuration for notification delivery workers.';

-- =========================================================
-- END OF MIGRATION 077
-- =========================================================
