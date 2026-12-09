
-- ============================================================
-- 040 - EXAM QUESTION BANK RESTORE REVISION
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- Restore is intentionally restricted to unused questions.
-- Historical exam content must not be changed retroactively.

-- ------------------------------------------------------------
-- 1. RESTORE QUESTION FROM REVISION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.restore_exam_question_revision(
    p_question_id UUID,
    p_revision_id UUID,
    p_actor_profile_id UUID,
    p_change_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_question RECORD;
    v_revision RECORD;
    v_data JSONB;
BEGIN
    IF p_question_id IS NULL
       OR p_revision_id IS NULL
       OR p_actor_profile_id IS NULL THEN
        RAISE EXCEPTION 'Parameter tidak lengkap';
    END IF;

    SELECT q.*
    INTO v_question
    FROM public.questions q
    WHERE q.id = p_question_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Soal tidak ditemukan';
    END IF;

    -- Do not modify questions already used in exam sessions.
    IF EXISTS (
        SELECT 1
        FROM public.exam_question_orders eqo
        WHERE eqo.question_id = p_question_id
    ) THEN
        RAISE EXCEPTION
            'Soal sudah digunakan dalam sesi ujian dan tidak dapat dipulihkan melalui fitur ini';
    END IF;

    SELECT h.*
    INTO v_revision
    FROM public.question_revision_history h
    WHERE h.id = p_revision_id
      AND h.question_id = p_question_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Riwayat revisi tidak ditemukan';
    END IF;

    -- For a revision, old_data contains the previous state.
    v_data := v_revision.old_data;

    IF v_data IS NULL THEN
        RAISE EXCEPTION
            'Versi ini tidak memiliki data sebelumnya untuk dipulihkan';
    END IF;

    UPDATE public.questions
    SET
        question_type = (v_data->>'question_type')::public.question_type,
        question_text = v_data->>'question_text',
        question_media = v_data->'question_media',
        explanation = v_data->>'explanation',
        points = (v_data->>'points')::NUMERIC,
        essay_rubric = v_data->'essay_rubric',
        is_active = (v_data->>'is_active')::BOOLEAN,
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
        'question_revision_restored',
        'questions',
        p_question_id,
        JSONB_BUILD_OBJECT(
            'restored_revision_id', p_revision_id,
            'restored_revision_number', v_revision.revision_number,
            'change_note', p_change_note
        ),
        NOW()
    );

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'question_id', p_question_id,
        'revision_id', p_revision_id,
        'message', 'Versi soal berhasil dipulihkan'
    );
END;
$$;


-- ------------------------------------------------------------
-- 2. RESTORE QUESTION OPTION FROM REVISION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.restore_exam_question_option_revision(
    p_option_id UUID,
    p_revision_id UUID,
    p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_option RECORD;
    v_revision RECORD;
    v_data JSONB;
BEGIN
    IF p_option_id IS NULL
       OR p_revision_id IS NULL
       OR p_actor_profile_id IS NULL THEN
        RAISE EXCEPTION 'Parameter tidak lengkap';
    END IF;

    SELECT qo.*
    INTO v_option
    FROM public.question_options qo
    WHERE qo.id = p_option_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilihan jawaban tidak ditemukan';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.exam_question_orders eqo
        WHERE eqo.question_id = v_option.question_id
    ) THEN
        RAISE EXCEPTION
            'Pilihan jawaban berasal dari soal yang sudah digunakan dalam ujian';
    END IF;

    SELECT h.*
    INTO v_revision
    FROM public.question_option_revision_history h
    WHERE h.id = p_revision_id
      AND h.option_id = p_option_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Riwayat pilihan jawaban tidak ditemukan';
    END IF;

    v_data := v_revision.old_data;

    IF v_data IS NULL THEN
        RAISE EXCEPTION
            'Riwayat ini tidak memiliki data sebelumnya';
    END IF;

    UPDATE public.question_options
    SET
        option_label = v_data->>'option_label',
        option_text = v_data->>'option_text',
        option_media = v_data->'option_media',
        is_correct = (v_data->>'is_correct')::BOOLEAN,
        sort_order = (v_data->>'sort_order')::INTEGER
    WHERE id = p_option_id;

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
        'question_option_revision_restored',
        'question_options',
        p_option_id,
        JSONB_BUILD_OBJECT(
            'restored_revision_id', p_revision_id,
            'restored_revision_number', v_revision.revision_number
        ),
        NOW()
    );

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'option_id', p_option_id,
        'revision_id', p_revision_id,
        'message', 'Pilihan jawaban berhasil dipulihkan'
    );
END;
$$;


-- ------------------------------------------------------------
-- 3. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.restore_exam_question_revision(UUID, UUID, UUID, TEXT)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.restore_exam_question_option_revision(UUID, UUID, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.restore_exam_question_revision(UUID, UUID, UUID, TEXT)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.restore_exam_question_option_revision(UUID, UUID, UUID)
TO service_role;


-- ------------------------------------------------------------
-- 4. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON FUNCTION
public.restore_exam_question_revision(UUID, UUID, UUID, TEXT)
IS 'Restores a question from a previous revision when it has not been used in an exam session.';

COMMENT ON FUNCTION
public.restore_exam_question_option_revision(UUID, UUID, UUID)
IS 'Restores an option from a previous revision when its question has not been used in an exam session.';


-- ============================================================
-- END OF MIGRATION 040
-- ============================================================
