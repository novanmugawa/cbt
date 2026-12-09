
-- ============================================================
-- 037 - EXAM QUESTION BANK BULK OPERATIONS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- ------------------------------------------------------------
-- 1. BULK ACTIVATE / DEACTIVATE QUESTIONS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bulk_update_question_status(
    p_question_ids UUID[],
    p_is_active BOOLEAN,
    p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_requested INTEGER;
    v_updated INTEGER;
    v_skipped INTEGER;
    v_question_ids UUID[];
BEGIN
    IF p_question_ids IS NULL
       OR p_is_active IS NULL
       OR p_actor_profile_id IS NULL THEN
        RAISE EXCEPTION 'Parameter tidak lengkap';
    END IF;

    IF CARDINALITY(p_question_ids) = 0 THEN
        RAISE EXCEPTION 'Pilih minimal satu soal';
    END IF;

    IF CARDINALITY(p_question_ids) > 500 THEN
        RAISE EXCEPTION 'Maksimal 500 soal dalam satu operasi';
    END IF;

    -- Remove duplicate IDs.
    SELECT ARRAY_AGG(DISTINCT x)
    INTO v_question_ids
    FROM UNNEST(p_question_ids) AS x
    WHERE x IS NOT NULL;

    v_requested := COALESCE(CARDINALITY(v_question_ids), 0);

    IF v_requested = 0 THEN
        RAISE EXCEPTION 'Tidak ada ID soal yang valid';
    END IF;

    -- Update only questions whose status changes.
    WITH changed AS (
        UPDATE public.questions q
        SET
            is_active = p_is_active,
            updated_at = NOW()
        WHERE q.id = ANY(v_question_ids)
          AND q.is_active IS DISTINCT FROM p_is_active
        RETURNING q.id, q.subject_id
    )
    SELECT COUNT(*)
    INTO v_updated
    FROM changed;

    v_skipped := v_requested - v_updated;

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
            WHEN p_is_active THEN 'bulk_question_activated'
            ELSE 'bulk_question_deactivated'
        END,
        'questions',
        NULL,
        JSONB_BUILD_OBJECT(
            'requested_count', v_requested,
            'updated_count', v_updated,
            'skipped_count', v_skipped,
            'question_ids', TO_JSONB(v_question_ids),
            'new_status', p_is_active
        ),
        NOW()
    );

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'requested_count', v_requested,
        'updated_count', v_updated,
        'skipped_count', v_skipped,
        'is_active', p_is_active,
        'message', 'Operasi massal selesai'
    );
END;
$$;


-- ------------------------------------------------------------
-- 2. BULK MOVE QUESTIONS TO ANOTHER SUBJECT
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bulk_move_questions_to_subject(
    p_question_ids UUID[],
    p_target_subject_id UUID,
    p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_requested INTEGER;
    v_updated INTEGER;
    v_used INTEGER;
    v_question_ids UUID[];
BEGIN
    IF p_question_ids IS NULL
       OR p_target_subject_id IS NULL
       OR p_actor_profile_id IS NULL THEN
        RAISE EXCEPTION 'Parameter tidak lengkap';
    END IF;

    SELECT ARRAY_AGG(DISTINCT x)
    INTO v_question_ids
    FROM UNNEST(p_question_ids) AS x
    WHERE x IS NOT NULL;

    v_requested := COALESCE(CARDINALITY(v_question_ids), 0);

    IF v_requested = 0 THEN
        RAISE EXCEPTION 'Pilih minimal satu soal';
    END IF;

    IF v_requested > 500 THEN
        RAISE EXCEPTION 'Maksimal 500 soal dalam satu operasi';
    END IF;

    -- Verify target subject.
    IF NOT EXISTS (
        SELECT 1
        FROM public.subjects s
        WHERE s.id = p_target_subject_id
    ) THEN
        RAISE EXCEPTION 'Mata pelajaran tujuan tidak ditemukan';
    END IF;

    -- Prevent moving questions already used in exam sessions.
    SELECT COUNT(DISTINCT q.id)
    INTO v_used
    FROM public.questions q
    JOIN public.exam_question_orders eqo
      ON eqo.question_id = q.id
    WHERE q.id = ANY(v_question_ids);

    IF v_used > 0 THEN
        RAISE EXCEPTION
            'Operasi dibatalkan: % soal sudah digunakan dalam sesi ujian',
            v_used;
    END IF;

    -- Ensure all requested questions exist.
    IF (
        SELECT COUNT(*)
        FROM public.questions q
        WHERE q.id = ANY(v_question_ids)
    ) <> v_requested THEN
        RAISE EXCEPTION 'Sebagian soal tidak ditemukan';
    END IF;

    UPDATE public.questions q
    SET
        subject_id = p_target_subject_id,
        updated_at = NOW()
    WHERE q.id = ANY(v_question_ids);

    GET DIAGNOSTICS v_updated = ROW_COUNT;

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
        'bulk_question_subject_changed',
        'questions',
        NULL,
        JSONB_BUILD_OBJECT(
            'question_ids', TO_JSONB(v_question_ids),
            'target_subject_id', p_target_subject_id,
            'updated_count', v_updated
        ),
        NOW()
    );

    RETURN JSONB_BUILD_OBJECT(
        'success', TRUE,
        'updated_count', v_updated,
        'target_subject_id', p_target_subject_id,
        'message', 'Mata pelajaran soal berhasil diperbarui'
    );
END;
$$;


-- ------------------------------------------------------------
-- 3. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.bulk_update_question_status(UUID[], BOOLEAN, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.bulk_move_questions_to_subject(UUID[], UUID, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.bulk_update_question_status(UUID[], BOOLEAN, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.bulk_move_questions_to_subject(UUID[], UUID, UUID)
TO service_role;


-- ------------------------------------------------------------
-- 4. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON FUNCTION
public.bulk_update_question_status(UUID[], BOOLEAN, UUID)
IS 'Activates or deactivates up to 500 questions in one operation.';

COMMENT ON FUNCTION
public.bulk_move_questions_to_subject(UUID[], UUID, UUID)
IS 'Moves unused questions to another subject with audit logging.';


-- ============================================================
-- END OF MIGRATION 037
-- ============================================================
