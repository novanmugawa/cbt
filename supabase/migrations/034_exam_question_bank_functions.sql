
-- ============================================================
-- 034 - EXAM QUESTION BANK SEARCH AND SUMMARY FUNCTIONS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- ------------------------------------------------------------
-- 1. SEARCH QUESTION BANK
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.search_exam_question_bank(
    p_subject_id UUID DEFAULT NULL,
    p_question_type TEXT DEFAULT NULL,
    p_is_active BOOLEAN DEFAULT NULL,
    p_search TEXT DEFAULT NULL,
    p_limit INTEGER DEFAULT 50,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    question_id UUID,
    subject_id UUID,
    question_type TEXT,
    question_text TEXT,
    points NUMERIC,
    is_active BOOLEAN,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    option_count BIGINT,
    correct_option_count BIGINT,
    usage_count BIGINT,
    total_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_limit INTEGER;
    v_offset INTEGER;
    v_search TEXT;
BEGIN
    -- Validate question type
    IF p_question_type IS NOT NULL
       AND p_question_type NOT IN ('multiple_choice', 'essay') THEN
        RAISE EXCEPTION 'Jenis soal tidak valid';
    END IF;

    -- Validate search length
    IF p_search IS NOT NULL AND LENGTH(p_search) > 200 THEN
        RAISE EXCEPTION 'Kata kunci maksimal 200 karakter';
    END IF;

    -- Limit pagination
    v_limit := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
    v_offset := LEAST(GREATEST(COALESCE(p_offset, 0), 0), 100000);

    v_search := NULLIF(TRIM(p_search), '');

    RETURN QUERY
    SELECT
        q.id,
        q.subject_id,
        q.question_type::TEXT,
        q.question_text,
        q.points,
        q.is_active,
        q.created_at,
        q.updated_at,

        (
            SELECT COUNT(*)
            FROM public.question_options qo
            WHERE qo.question_id = q.id
        ) AS option_count,

        (
            SELECT COUNT(*)
            FROM public.question_options qo
            WHERE qo.question_id = q.id
              AND qo.is_correct = TRUE
        ) AS correct_option_count,

        (
            SELECT COUNT(DISTINCT eqo.session_id)
            FROM public.exam_question_orders eqo
            WHERE eqo.question_id = q.id
        ) AS usage_count,

        COUNT(*) OVER() AS total_count

    FROM public.questions q

    WHERE
        (p_subject_id IS NULL OR q.subject_id = p_subject_id)

        AND (
            p_question_type IS NULL
            OR q.question_type::TEXT = p_question_type
        )

        AND (
            p_is_active IS NULL
            OR q.is_active = p_is_active
        )

        AND (
            v_search IS NULL
            OR q.question_text ILIKE '%' || v_search || '%'
        )

    ORDER BY q.created_at DESC, q.id

    LIMIT v_limit
    OFFSET v_offset;
END;
$$;


-- ------------------------------------------------------------
-- 2. QUESTION BANK SUMMARY
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_exam_question_bank_summary(
    p_subject_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_result JSONB;
BEGIN
    SELECT JSONB_BUILD_OBJECT(
        'total_questions',
        COUNT(*),

        'active_questions',
        COUNT(*) FILTER (WHERE q.is_active = TRUE),

        'inactive_questions',
        COUNT(*) FILTER (WHERE q.is_active = FALSE),

        'multiple_choice',
        COUNT(*) FILTER (
            WHERE q.question_type::TEXT = 'multiple_choice'
        ),

        'essay',
        COUNT(*) FILTER (
            WHERE q.question_type::TEXT = 'essay'
        ),

        'total_options',
        COALESCE(SUM(
            (
                SELECT COUNT(*)
                FROM public.question_options qo
                WHERE qo.question_id = q.id
            )
        ), 0)
    )
    INTO v_result
    FROM public.questions q
    WHERE
        p_subject_id IS NULL
        OR q.subject_id = p_subject_id;

    RETURN COALESCE(v_result, '{}'::JSONB);
END;
$$;


-- ------------------------------------------------------------
-- 3. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.search_exam_question_bank(
    UUID, TEXT, BOOLEAN, TEXT, INTEGER, INTEGER
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_exam_question_bank_summary(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.search_exam_question_bank(
    UUID, TEXT, BOOLEAN, TEXT, INTEGER, INTEGER
) TO service_role;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_bank_summary(UUID)
TO service_role;


-- ------------------------------------------------------------
-- 4. FUNCTION DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON FUNCTION public.search_exam_question_bank(
    UUID, TEXT, BOOLEAN, TEXT, INTEGER, INTEGER
) IS
'Search and filter question bank for trusted backend services.';

COMMENT ON FUNCTION public.get_exam_question_bank_summary(UUID) IS
'Returns question bank statistics for a subject or all subjects.';


-- ============================================================
-- END OF MIGRATION 034
-- ============================================================
