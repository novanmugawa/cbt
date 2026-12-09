
-- =========================================================
-- 078 - NOTIFICATION EVENT AUDIT
-- =========================================================

CREATE OR REPLACE FUNCTION
public.trg_audit_notification_queue_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_action TEXT;
    v_details JSONB;
BEGIN

    IF TG_OP = 'INSERT' THEN
        v_action := 'queue_created';

        v_details := jsonb_build_object(
            'new_status', NEW.delivery_status,
            'attempt_count', NEW.attempt_count,
            'max_attempts', NEW.max_attempts
        );

    ELSIF TG_OP = 'UPDATE' THEN

        IF OLD.delivery_status IS NOT DISTINCT FROM NEW.delivery_status
           AND OLD.attempt_count IS NOT DISTINCT FROM NEW.attempt_count
        THEN
            RETURN NEW;
        END IF;

        v_action := 'queue_status_changed';

        v_details := jsonb_build_object(
            'old_status', OLD.delivery_status,
            'new_status', NEW.delivery_status,
            'old_attempt_count', OLD.attempt_count,
            'new_attempt_count', NEW.attempt_count,
            'last_error', NEW.last_error
        );

    ELSE
        RETURN NEW;
    END IF;


    INSERT INTO public.exam_question_notification_access_audit (
        queue_id,
        action,
        details
    )
    VALUES (
        NEW.id,
        v_action,
        v_details
    );

    RETURN NEW;
END;
$$;


DROP TRIGGER IF EXISTS
trg_audit_notification_queue_event
ON public.exam_question_notification_delivery_queue;


CREATE TRIGGER
trg_audit_notification_queue_event
AFTER INSERT OR UPDATE
ON public.exam_question_notification_delivery_queue
FOR EACH ROW
EXECUTE FUNCTION
public.trg_audit_notification_queue_event();


REVOKE ALL ON FUNCTION
public.trg_audit_notification_queue_event()
FROM PUBLIC, anon, authenticated;


COMMENT ON FUNCTION
public.trg_audit_notification_queue_event()
IS 'Automatically records notification delivery queue creation and status changes.';

-- =========================================================
-- END OF MIGRATION 078
-- =========================================================
