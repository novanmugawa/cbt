
-- ============================================================
-- 035 - EXAM QUESTION BANK STATUS MANAGEMENT
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- ------------------------------------------------------------
-- 1. ACTIVATE / DEACTIVATE QUESTION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_exam_question_status(
    p_question_id UUID,
    p_is_active BOOLEAN,
    p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_question RECORD;
BEGIN
    IF p_question_id IS NULL OR p_is_active IS NULL
       OR p_actor_profile_id IS NULL THEN
        RAISE EXCEPTION 'Parameter tidak lengkap';
    END IF;

    SELECT q.id, q.subject_id, q.is_active
    INTO v_question
    FROM public.questions q
    WHERE q.id = p_question_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Soal tidak ditemukan';
    END IF;

    UPDATE public.questions
    SET
        is_active = p_is_active,
        updated_at = NOW()
    WHERE id = p_question_id;

    INSERT INTO public.audit_logs (
        actor_profile_id,
        action,
        entity_table,
        entity_id,
        details,
        created_at
    )
    VALUES (
        p_actor_profile_id,
        CASE
            WHEN p_is_active THEN 'question_activated'
            ELSE 'question_deactivated'
        END,
        'questions',
        p_question_id,
        JSONB_BUILD_OBJECT(
            'previous_status', v_question.is_active,
            'new_status', p_is_active,
            'subject_id', v_question.subject_id
        ),
        NOW()
    );

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'question_id', p_question_id,
        'is_active', p_is_active,
        'message',
        CASE
            WHEN p_is_active THEN 'Soal berhasil diaktifkan'
            ELSE 'Soal berhasil dinonaktifkan'
        END
    );
END;
$$;


-- ------------------------------------------------------------
-- 2. SAFE QUESTION DELETION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_exam_question(
    p_question_id UUID,
    p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_question RECORD;
    v_usage_count BIGINT;
BEGIN
    IF p_question_id IS NULL OR p_actor_profile_id IS NULL THEN
        RAISE EXCEPTION 'Parameter tidak lengkap';
    END IF;

    SELECT q.id, q.subject_id, q.question_text
    INTO v_question
    FROM public.questions q
    WHERE q.id = p_question_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Soal tidak ditemukan';
    END IF;

    SELECT COUNT(DISTINCT eqo.session_id)
    INTO v_usage_count
    FROM public.exam_question_orders eqo
    WHERE eqo.question_id = p_question_id;

    IF v_usage_count > 0 THEN
        RETURN JSONB_BUILD_OBJECT(
            'success', FALSE,
            'deleted', FALSE,
            'question_id', p_question_id,
            'usage_count', v_usage_count,
            'message',
            'Soal tidak dapat dihapus karena sudah digunakan dalam sesi ujian. Nonaktifkan soal sebagai gantinya.'
        );
    END IF;

    -- Save audit information before deletion.
    INSERT INTO public.audit_logs (
        actor_profile_id,
        action,
        entity_table,
        entity_id,
        details,
        created_at
    )
    VALUES (
        p_actor_profile_id,
        'question_deleted',
        'questions',
        p_question_id,
        JSONB_BUILD_OBJECT(
            'subject_id', v_question.subject_id,
            'question_text', LEFT(v_question.question_text, 300)
        ),
        NOW()
    );

    -- Delete options first.
    DELETE FROM public.question_options
    WHERE question_id = p_question_id;

    -- Delete question.
    DELETE FROM public.questions
    WHERE id = p_question_id;

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'deleted', TRUE,
        'question_id', p_question_id,
        'message', 'Soal berhasil dihapus'
    );
END;
$$;


-- ------------------------------------------------------------
-- 3. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.set_exam_question_status(UUID, BOOLEAN, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.delete_exam_question(UUID, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.set_exam_question_status(UUID, BOOLEAN, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.delete_exam_question(UUID, UUID)
TO service_role;


-- ------------------------------------------------------------
-- 4. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON FUNCTION public.set_exam_question_status(UUID, BOOLEAN, UUID)
IS 'Activates or deactivates a question and records the audit event.';

COMMENT ON FUNCTION public.delete_exam_question(UUID, UUID)
IS 'Deletes an unused question after checking exam session usage.';


-- ============================================================
-- END OF MIGRATION 035
-- ============================================================
