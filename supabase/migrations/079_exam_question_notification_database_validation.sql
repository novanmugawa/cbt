
-- =========================================================
-- 079 - NOTIFICATION DATABASE VALIDATION
-- =========================================================

CREATE OR REPLACE FUNCTION
public.validate_exam_question_notification_database()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_checks JSONB;
    v_missing INTEGER;
BEGIN

    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;


    WITH required_objects(object_name, object_type) AS (
        VALUES
        ('exam_question_import_notifications', 'table'),
        ('exam_question_notification_delivery_queue', 'table'),
        ('exam_question_notification_delivery_attempts', 'table'),
        ('exam_question_notification_access_audit', 'table'),
        ('exam_question_notification_settings', 'table'),
        ('exam_question_notification_queue_stats', 'view'),
        ('exam_question_notification_delivery_analytics', 'view'),
        ('exam_question_notification_dashboard_summary', 'view'),
        ('exam_question_notification_operational_dashboard', 'view')
    ),
    checked AS (
        SELECT
            object_name,
            object_type,
            CASE
                WHEN object_type = 'table'
                    THEN to_regclass(
                        'public.' || object_name
                    ) IS NOT NULL

                WHEN object_type = 'view'
                    THEN EXISTS (
                        SELECT 1
                        FROM information_schema.views v
                        WHERE v.table_schema = 'public'
                          AND v.table_name = object_name
                    )

                ELSE FALSE
            END AS exists
        FROM required_objects
    )
    SELECT
        COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'object', object_name,
                    'type', object_type,
                    'exists', exists
                )
                ORDER BY object_name
            ),
            '[]'::JSONB
        ),
        COUNT(*) FILTER (WHERE NOT exists)
    INTO v_checks, v_missing
    FROM checked;


    RETURN jsonb_build_object(
        'valid', v_missing = 0,
        'checked_at', NOW(),
        'total_objects', jsonb_array_length(v_checks),
        'missing_objects', v_missing,
        'checks', v_checks
    );
END;
$$;


REVOKE ALL ON FUNCTION
public.validate_exam_question_notification_database()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.validate_exam_question_notification_database()
TO service_role;


COMMENT ON FUNCTION
public.validate_exam_question_notification_database()
IS 'Validates the existence of required notification database tables and views.';

-- =========================================================
-- END OF MIGRATION 079
-- =========================================================
