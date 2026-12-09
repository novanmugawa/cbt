
-- ============================================================
-- 041 - EXAM QUESTION BANK ADVANCED FILTER
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

CREATE OR REPLACE FUNCTION public.filter_exam_question_bank(
    p_subject_id UUID DEFAULT NULL,
    p_question_type TEXT DEFAULT NULL,
    p_is_active BOOLEAN DEFAULT NULL,
    p_min_points NUMERIC DEFAULT NULL,
    p_max_points NUMERIC DEFAULT NULL,
    p_created_from TIMESTAMPTZ DEFAULT NULL,
    p_created_to TIMESTAMPTZ DEFAULT NULL,
    p_created_by UUID DEFAULT NULL,
    p_min_options INTEGER DEFAULT NULL,
    p_max_options INTEGER DEFAULT NULL,
    p_usage_status TEXT DEFAULT NULL,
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
    created_by UUID,
    created_at TIMESTAMPTZ,
    option_count BIGINT,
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
BEGIN
    -- Validate question type.
    IF p_question_type IS NOT NULL
       AND p_question_type NOT IN ('multiple_choice', 'essay') THEN
        RAISE EXCEPTION 'Jenis soal tidak valid';
    END IF;

    -- Validate usage status.
    IF p_usage_status IS NOT NULL
       AND p_usage_status NOT IN ('used', 'unused', 'all') THEN
        RAISE EXCEPTION 'Status penggunaan tidak valid';
    END IF;

    -- Validate numeric range.
    IF p_min_points IS NOT NULL
       AND p_max_points IS NOT NULL
       AND p_min_points > p_max_points THEN
        RAISE EXCEPTION 'Rentang bobot nilai tidak valid';
    END IF;

    -- Validate date range.
    IF p_created_from IS NOT NULL
       AND p_created_to IS NOT NULL
       AND p_created_from > p_created_to THEN
        RAISE EXCEPTION 'Rentang tanggal tidak valid';
    END IF;

    IF p_min_options IS NOT NULL AND p_min_options < 0 THEN
        RAISE EXCEPTION 'Jumlah pilihan minimal tidak valid';
    END IF;

    IF p_max_options IS NOT NULL AND p_max_options < 0 THEN
        RAISE EXCEPTION 'Jumlah pilihan maksimal tidak valid';
    END IF;

    IF p_min_options IS NOT NULL
       AND p_max_options IS NOT NULL
       AND p_min_options > p_max_options THEN
        RAISE EXCEPTION 'Rentang jumlah pilihan tidak valid';
    END IF;

    v_limit := LEAST(
        GREATEST(COALESCE(p_limit, 50), 1),
        100
    );

    v_offset := LEAST(
        GREATEST(COALESCE(p_offset, 0), 0),
        100000
    );

    RETURN QUERY
    WITH question_data AS (
        SELECT
            q.id,
            q.subject_id,
            q.question_type::TEXT AS q_type,
            q.question_text,
            q.points,
            q.is_active,
            q.created_by,
            q.created_at,

            (
                SELECT COUNT(*)
                FROM public.question_options qo
                WHERE qo.question_id = q.id
            ) AS option_total,

            (
                SELECT COUNT(DISTINCT eqo.session_id)
                FROM public.exam_question_orders eqo
                WHERE eqo.question_id = q.id
            ) AS usage_total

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
                p_min_points IS NULL
                OR q.points >= p_min_points
            )

            AND (
                p_max_points IS NULL
                OR q.points <= p_max_points
            )

            AND (
                p_created_from IS NULL
                OR q.created_at >= p_created_from
            )

            AND (
                p_created_to IS NULL
                OR q.created_at <= p_created_to
            )

            AND (
                p_created_by IS NULL
                OR q.created_by = p_created_by
            )
    ),
    filtered_questions AS (
        SELECT *
        FROM question_data qd
        WHERE
            (
                p_min_options IS NULL
                OR qd.option_total >= p_min_options
            )

            AND (
                p_max_options IS NULL
                OR qd.option_total <= p_max_options
            )

            AND (
                p_usage_status IS NULL
                OR p_usage_status = 'all'
                OR (
                    p_usage_status = 'used'
                    AND qd.usage_total > 0
                )
                OR (
                    p_usage_status = 'unused'
                    AND qd.usage_total = 0
                )
            )
    )
    SELECT
        fq.id,
        fq.subject_id,
        fq.q_type,
        fq.question_text,
        fq.points,
        fq.is_active,
        fq.created_by,
        fq.created_at,
        fq.option_total,
        fq.usage_total,
        COUNT(*) OVER() AS total_count
    FROM filtered_questions fq
    ORDER BY fq.created_at DESC, fq.id
    LIMIT v_limit
    OFFSET v_offset;
END;
$$;


-- ------------------------------------------------------------
-- FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.filter_exam_question_bank(
    UUID, TEXT, BOOLEAN, NUMERIC, NUMERIC,
    TIMESTAMPTZ, TIMESTAMPTZ, UUID,
    INTEGER, INTEGER, TEXT, INTEGER, INTEGER
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.filter_exam_question_bank(
    UUID, TEXT, BOOLEAN, NUMERIC, NUMERIC,
    TIMESTAMPTZ, TIMESTAMPTZ, UUID,
    INTEGER, INTEGER, TEXT, INTEGER, INTEGER
)
TO service_role;


-- ------------------------------------------------------------
-- DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON FUNCTION public.filter_exam_question_bank(
    UUID, TEXT, BOOLEAN, NUMERIC, NUMERIC,
    TIMESTAMPTZ, TIMESTAMPTZ, UUID,
    INTEGER, INTEGER, TEXT, INTEGER, INTEGER
)
IS 'Advanced question bank filtering by subject, type, points, dates, creator, option count and usage status.';


-- ============================================================
-- END OF MIGRATION 041
-- ============================================================
