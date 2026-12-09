
-- ============================================================
-- 042 - EXAM QUESTION BANK QUALITY ANALYSIS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- ------------------------------------------------------------
-- 1. QUESTION QUALITY ANALYSIS VIEW
-- ------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_exam_question_quality_analysis
WITH (security_invoker = true)
AS
SELECT
    q.id AS question_id,
    q.subject_id,
    q.question_type::TEXT AS question_type,
    q.question_text,
    q.points,
    q.is_active,
    q.created_by,
    q.created_at,

    COALESCE(opt.option_count, 0) AS option_count,
    COALESCE(opt.correct_option_count, 0) AS correct_option_count,

    CASE
        WHEN q.question_type::TEXT = 'multiple_choice'
             AND COALESCE(opt.option_count, 0) < 2
        THEN TRUE
        ELSE FALSE
    END AS insufficient_options,

    CASE
        WHEN q.question_type::TEXT = 'multiple_choice'
             AND COALESCE(opt.correct_option_count, 0) = 0
        THEN TRUE
        ELSE FALSE
    END AS missing_correct_answer,

    CASE
        WHEN q.question_type::TEXT = 'multiple_choice'
             AND COALESCE(opt.correct_option_count, 0) > 1
        THEN TRUE
        ELSE FALSE
    END AS multiple_correct_answers,

    CASE
        WHEN q.question_type::TEXT = 'essay'
             AND (
                 q.essay_rubric IS NULL
                 OR q.essay_rubric = '{}'::JSONB
             )
        THEN TRUE
        ELSE FALSE
    END AS missing_essay_rubric,

    CASE
        WHEN q.explanation IS NULL
             OR LENGTH(TRIM(q.explanation)) = 0
        THEN TRUE
        ELSE FALSE
    END AS missing_explanation,

    CASE
        WHEN q.question_text IS NULL
             OR LENGTH(TRIM(q.question_text)) < 10
        THEN TRUE
        ELSE FALSE
    END AS insufficient_question_text,

    CASE
        WHEN q.points IS NULL OR q.points <= 0
        THEN TRUE
        ELSE FALSE
    END AS invalid_points,

    CASE
        WHEN q.question_type::TEXT = 'multiple_choice'
             AND (
                 COALESCE(opt.option_count, 0) < 2
                 OR COALESCE(opt.correct_option_count, 0) <> 1
             )
        THEN 'needs_revision'

        WHEN q.question_type::TEXT = 'essay'
             AND (
                 q.essay_rubric IS NULL
                 OR q.essay_rubric = '{}'::JSONB
             )
        THEN 'needs_revision'

        WHEN q.points IS NULL OR q.points <= 0
        THEN 'needs_revision'

        WHEN q.question_text IS NULL
             OR LENGTH(TRIM(q.question_text)) < 10
        THEN 'needs_revision'

        ELSE 'review_recommended'
    END AS quality_status

FROM public.questions q

LEFT JOIN LATERAL (
    SELECT
        COUNT(*) AS option_count,
        COUNT(*) FILTER (
            WHERE qo.is_correct = TRUE
        ) AS correct_option_count
    FROM public.question_options qo
    WHERE qo.question_id = q.id
) opt ON TRUE;


-- ------------------------------------------------------------
-- 2. QUESTION QUALITY SUMMARY VIEW
-- ------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_exam_question_quality_summary
WITH (security_invoker = true)
AS
SELECT
    subject_id,

    COUNT(*) AS total_questions,

    COUNT(*) FILTER (
        WHERE quality_status = 'needs_revision'
    ) AS questions_needing_revision,

    COUNT(*) FILTER (
        WHERE quality_status = 'review_recommended'
    ) AS questions_recommended_for_review,

    COUNT(*) FILTER (
        WHERE insufficient_options
    ) AS insufficient_options_count,

    COUNT(*) FILTER (
        WHERE missing_correct_answer
    ) AS missing_answer_key_count,

    COUNT(*) FILTER (
        WHERE multiple_correct_answers
    ) AS multiple_answer_key_count,

    COUNT(*) FILTER (
        WHERE missing_essay_rubric
    ) AS missing_rubric_count,

    COUNT(*) FILTER (
        WHERE missing_explanation
    ) AS missing_explanation_count,

    COUNT(*) FILTER (
        WHERE invalid_points
    ) AS invalid_points_count

FROM public.v_exam_question_quality_analysis
GROUP BY subject_id;


-- ------------------------------------------------------------
-- 3. FUNCTION: GET QUALITY REPORT
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_exam_question_quality_report(
    p_subject_id UUID DEFAULT NULL,
    p_only_problems BOOLEAN DEFAULT FALSE,
    p_limit INTEGER DEFAULT 100,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    question_id UUID,
    subject_id UUID,
    question_type TEXT,
    question_text TEXT,
    points NUMERIC,
    quality_status TEXT,
    insufficient_options BOOLEAN,
    missing_correct_answer BOOLEAN,
    multiple_correct_answers BOOLEAN,
    missing_essay_rubric BOOLEAN,
    missing_explanation BOOLEAN,
    invalid_points BOOLEAN,
    total_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_limit INTEGER;
    v_offset INTEGER;
BEGIN
    v_limit := LEAST(
        GREATEST(COALESCE(p_limit, 100), 1),
        200
    );

    v_offset := LEAST(
        GREATEST(COALESCE(p_offset, 0), 0),
        100000
    );

    RETURN QUERY
    SELECT
        q.question_id,
        q.subject_id,
        q.question_type,
        q.question_text,
        q.points,
        q.quality_status,
        q.insufficient_options,
        q.missing_correct_answer,
        q.multiple_correct_answers,
        q.missing_essay_rubric,
        q.missing_explanation,
        q.invalid_points,
        COUNT(*) OVER() AS total_count

    FROM public.v_exam_question_quality_analysis q

    WHERE
        (p_subject_id IS NULL OR q.subject_id = p_subject_id)

        AND (
            NOT p_only_problems
            OR q.quality_status = 'needs_revision'
        )

    ORDER BY
        CASE
            WHEN q.quality_status = 'needs_revision' THEN 0
            ELSE 1
        END,
        q.created_at DESC

    LIMIT v_limit
    OFFSET v_offset;
END;
$$;


-- ------------------------------------------------------------
-- 4. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.get_exam_question_quality_report(
    UUID, BOOLEAN, INTEGER, INTEGER
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_quality_report(
    UUID, BOOLEAN, INTEGER, INTEGER
)
TO service_role;


-- ------------------------------------------------------------
-- 5. VIEW PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON public.v_exam_question_quality_analysis
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON public.v_exam_question_quality_summary
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.v_exam_question_quality_analysis
TO service_role;

GRANT SELECT ON public.v_exam_question_quality_summary
TO service_role;


-- ------------------------------------------------------------
-- 6. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON VIEW public.v_exam_question_quality_analysis
IS 'Analyzes the completeness and structural quality of exam questions.';

COMMENT ON VIEW public.v_exam_question_quality_summary
IS 'Summarizes question quality by subject.';

COMMENT ON FUNCTION public.get_exam_question_quality_report(
    UUID, BOOLEAN, INTEGER, INTEGER
)
IS 'Returns a paginated question quality report for trusted backend services.';


-- ============================================================
-- END OF MIGRATION 042
-- ============================================================
