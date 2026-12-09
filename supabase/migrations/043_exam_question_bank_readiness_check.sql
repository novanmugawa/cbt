
-- ============================================================
-- 043 - EXAM QUESTION BANK READINESS CHECK
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- ------------------------------------------------------------
-- 1. QUESTION BANK READINESS FUNCTION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_exam_question_bank_readiness(
    p_subject_id UUID,
    p_required_mcq INTEGER DEFAULT 0,
    p_required_essay INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_total_mcq INTEGER;
    v_total_essay INTEGER;
    v_ready_mcq INTEGER;
    v_ready_essay INTEGER;
    v_problem_mcq INTEGER;
    v_problem_essay INTEGER;
    v_total_ready INTEGER;
    v_total_required INTEGER;
    v_is_ready BOOLEAN;
BEGIN
    IF p_subject_id IS NULL THEN
        RAISE EXCEPTION 'Mata pelajaran wajib dipilih';
    END IF;

    IF COALESCE(p_required_mcq, 0) < 0
       OR COALESCE(p_required_essay, 0) < 0 THEN
        RAISE EXCEPTION 'Jumlah soal tidak boleh negatif';
    END IF;

    IF p_required_mcq > 500 OR p_required_essay > 500 THEN
        RAISE EXCEPTION 'Jumlah soal yang diminta terlalu besar';
    END IF;

    -- Count all active questions.
    SELECT
        COUNT(*) FILTER (
            WHERE q.question_type::TEXT = 'multiple_choice'
        )::INTEGER,

        COUNT(*) FILTER (
            WHERE q.question_type::TEXT = 'essay'
        )::INTEGER

    INTO
        v_total_mcq,
        v_total_essay

    FROM public.questions q
    WHERE q.subject_id = p_subject_id
      AND q.is_active = TRUE;

    -- Count structurally ready multiple-choice questions.
    SELECT COUNT(*)::INTEGER
    INTO v_ready_mcq
    FROM public.v_exam_question_quality_analysis q
    WHERE q.subject_id = p_subject_id
      AND q.question_type = 'multiple_choice'
      AND q.is_active = TRUE
      AND q.quality_status = 'review_recommended';

    -- Count structurally ready essay questions.
    SELECT COUNT(*)::INTEGER
    INTO v_ready_essay
    FROM public.v_exam_question_quality_analysis q
    WHERE q.subject_id = p_subject_id
      AND q.question_type = 'essay'
      AND q.is_active = TRUE
      AND q.quality_status = 'review_recommended';

    v_problem_mcq := GREATEST(
        v_total_mcq - v_ready_mcq,
        0
    );

    v_problem_essay := GREATEST(
        v_total_essay - v_ready_essay,
        0
    );

    v_total_required :=
        COALESCE(p_required_mcq, 0)
        + COALESCE(p_required_essay, 0);

    v_total_ready := v_ready_mcq + v_ready_essay;

    v_is_ready :=
        v_ready_mcq >= COALESCE(p_required_mcq, 0)
        AND v_ready_essay >= COALESCE(p_required_essay, 0);

    RETURN JSONB_BUILD_OBJECT(
        'subject_id', p_subject_id,

        'is_ready', v_is_ready,

        'required', JSONB_BUILD_OBJECT(
            'multiple_choice', COALESCE(p_required_mcq, 0),
            'essay', COALESCE(p_required_essay, 0),
            'total', v_total_required
        ),

        'available', JSONB_BUILD_OBJECT(
            'multiple_choice', v_total_mcq,
            'essay', v_total_essay,
            'total', v_total_mcq + v_total_essay
        ),

        'ready_questions', JSONB_BUILD_OBJECT(
            'multiple_choice', v_ready_mcq,
            'essay', v_ready_essay,
            'total', v_total_ready
        ),

        'problem_questions', JSONB_BUILD_OBJECT(
            'multiple_choice', v_problem_mcq,
            'essay', v_problem_essay
        ),

        'message',
        CASE
            WHEN v_is_ready
            THEN 'Bank soal mencukupi secara struktural untuk kebutuhan ujian'
            ELSE 'Bank soal belum mencukupi. Periksa jumlah dan kualitas soal.'
        END
    );
END;
$$;


-- ------------------------------------------------------------
-- 2. EXAM QUESTION READINESS VIEW
-- ------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_exam_question_bank_readiness
WITH (security_invoker = true)
AS
SELECT
    s.id AS subject_id,
    COUNT(q.id) FILTER (
        WHERE q.question_type::TEXT = 'multiple_choice'
          AND q.is_active = TRUE
    ) AS active_mcq_count,

    COUNT(q.id) FILTER (
        WHERE q.question_type::TEXT = 'essay'
          AND q.is_active = TRUE
    ) AS active_essay_count,

    COUNT(q.id) FILTER (
        WHERE q.is_active = TRUE
    ) AS total_active_questions

FROM public.subjects s
LEFT JOIN public.questions q
    ON q.subject_id = s.id
GROUP BY s.id;


-- ------------------------------------------------------------
-- 3. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.check_exam_question_bank_readiness(UUID, INTEGER, INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.check_exam_question_bank_readiness(UUID, INTEGER, INTEGER)
TO service_role;

REVOKE ALL ON public.v_exam_question_bank_readiness
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.v_exam_question_bank_readiness
TO service_role;


-- ------------------------------------------------------------
-- 4. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON FUNCTION
public.check_exam_question_bank_readiness(UUID, INTEGER, INTEGER)
IS 'Checks active question bank quantity and structural readiness for an exam.';

COMMENT ON VIEW public.v_exam_question_bank_readiness
IS 'Shows active question counts grouped by subject.';


-- ============================================================
-- END OF MIGRATION 043
-- ============================================================
