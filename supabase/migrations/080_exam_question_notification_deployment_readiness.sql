
-- =========================================================
-- 080 - NOTIFICATION DEPLOYMENT READINESS
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_exam_question_notification_deployment_readiness()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_validation JSONB;
    v_health JSONB;
    v_settings JSONB;
    v_ready BOOLEAN;
    v_enabled BOOLEAN;
BEGIN

    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;


    v_validation :=
        public.validate_exam_question_notification_database();

    v_health :=
        public.get_exam_question_notification_system_health();

    v_settings :=
        public.get_exam_question_notification_settings();


    v_enabled := COALESCE(
        (v_settings ->> 'notification_enabled')::BOOLEAN,
        FALSE
    );


    v_ready :=
        COALESCE((v_validation ->> 'valid')::BOOLEAN, FALSE)
        AND v_enabled
        AND COALESCE(v_health ->> 'status', 'critical') <> 'critical';


    RETURN jsonb_build_object(
        'system', 'CBT ASTS Notification Service',
        'checked_at', NOW(),

        'deployment_ready', v_ready,

        'validation', v_validation,

        'health', v_health,

        'configuration', jsonb_build_object(
            'notification_enabled', v_enabled,
            'settings', v_settings
        ),

        'next_steps', CASE
            WHEN NOT COALESCE(
                (v_validation ->> 'valid')::BOOLEAN,
                FALSE
            )
            THEN jsonb_build_array(
                'Complete missing database objects before deployment.'
            )

            WHEN NOT v_enabled
            THEN jsonb_build_array(
                'Enable notification processing in operational settings.'
            )

            WHEN v_health ->> 'status' = 'critical'
            THEN jsonb_build_array(
                'Resolve critical notification queue health issues.'
            )

            ELSE jsonb_build_array(
                'Configure and test the backend delivery worker.',
                'Configure scheduled recovery and retry jobs.',
                'Test notification delivery before production use.'
            )
        END
    );

END;
$$;


REVOKE ALL ON FUNCTION
public.get_exam_question_notification_deployment_readiness()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_notification_deployment_readiness()
TO service_role;


COMMENT ON FUNCTION
public.get_exam_question_notification_deployment_readiness()
IS 'Combines database validation, notification health, and settings into a deployment readiness report.';

-- =========================================================
-- END OF MIGRATION 080
-- =========================================================
