
-- =========================================================
-- 044 EXAM QUESTION BANK STATISTICS
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================
-- Statistik bank soal untuk dashboard Admin/Guru.
-- Akses hanya melalui backend terpercaya (service_role).
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_exam_question_bank_dashboard_statistics(
    p_subject_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_total BIGINT := 0;
    v_active BIGINT := 0;
    v_inactive BIGINT := 0;
    v_mcq BIGINT := 0;
    v_essay BIGINT := 0;
    v_used BIGINT := 0;
    v_unused BIGINT := 0;
    v_needs_revision BIGINT := 0;

    v_average_points NUMERIC := 0;
    v_minimum_points NUMERIC := 0;
    v_maximum_points NUMERIC := 0;

    v_by_type JSONB := '[]'::JSONB;
    v_by_status JSONB := '[]'::JSONB;
    v_by_creator JSONB := '[]'::JSONB;
    v_points_distribution JSONB := '[]'::JSONB;
BEGIN
    -- Statistik utama
    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE q.is_active = TRUE),
        COUNT(*) FILTER (WHERE q.is_active = FALSE),
        COUNT(*) FILTER (
            WHERE q.question_type::TEXT = 'multiple_choice'
        ),
        COUNT(*) FILTER (
            WHERE q.question_type::TEXT = 'essay'
        ),
        COALESCE(AVG(q.points), 0),
        COALESCE(MIN(q.points), 0),
        COALESCE(MAX(q.points), 0)
    INTO
        v_total,
        v_active,
        v_inactive,
        v_mcq,
        v_essay,
        v_average_points,
        v_minimum_points,
        v_maximum_points
    FROM public.questions q
    WHERE
        p_subject_id IS NULL
        OR q.subject_id = p_subject_id;

    -- Soal yang sudah dan belum digunakan dalam ujian
    SELECT
        COUNT(*) FILTER (
            WHERE EXISTS (
                SELECT 1
                FROM public.exam_question_orders eqo
                WHERE eqo.question_id = q.id
            )
        ),
        COUNT(*) FILTER (
            WHERE NOT EXISTS (
                SELECT 1
                FROM public.exam_question_orders eqo
                WHERE eqo.question_id = q.id
            )
        )
    INTO v_used, v_unused
    FROM public.questions q
    WHERE
        p_subject_id IS NULL
        OR q.subject_id = p_subject_id;

    -- Soal yang membutuhkan perbaikan berdasarkan analisis kualitas
    SELECT COUNT(*)
    INTO v_needs_revision
    FROM public.v_exam_question_quality_analysis qa
    WHERE
        qa.quality_status = 'needs_revision'
        AND (
            p_subject_id IS NULL
            OR qa.subject_id = p_subject_id
        );

    -- Statistik berdasarkan jenis soal
    SELECT COALESCE(
        JSONB_AGG(
            JSONB_BUILD_OBJECT(
                'question_type', x.question_type,
                'total', x.total
            )
            ORDER BY x.question_type
        ),
        '[]'::JSONB
    )
    INTO v_by_type
    FROM (
        SELECT
            q.question_type::TEXT AS question_type,
            COUNT(*) AS total
        FROM public.questions q
        WHERE
            p_subject_id IS NULL
            OR q.subject_id = p_subject_id
        GROUP BY q.question_type
    ) x;

    -- Statistik berdasarkan status aktif
    SELECT COALESCE(
        JSONB_AGG(
            JSONB_BUILD_OBJECT(
                'status', x.status,
                'total', x.total
            )
            ORDER BY x.status
        ),
        '[]'::JSONB
    )
    INTO v_by_status
    FROM (
        SELECT
            CASE
                WHEN q.is_active THEN 'active'
                ELSE 'inactive'
            END AS status,
            COUNT(*) AS total
        FROM public.questions q
        WHERE
            p_subject_id IS NULL
            OR q.subject_id = p_subject_id
        GROUP BY q.is_active
    ) x;

    -- Statistik berdasarkan pembuat soal
    SELECT COALESCE(
        JSONB_AGG(
            JSONB_BUILD_OBJECT(
                'creator_id', x.created_by,
                'creator_name', x.creator_name,
                'total', x.total
            )
            ORDER BY x.total DESC
        ),
        '[]'::JSONB
    )
    INTO v_by_creator
    FROM (
        SELECT
            q.created_by,
            COALESCE(
                p.full_name,
                'Tidak diketahui'
            ) AS creator_name,
            COUNT(*) AS total
        FROM public.questions q
        LEFT JOIN public.profiles p
            ON p.id = q.created_by
        WHERE
            p_subject_id IS NULL
            OR q.subject_id = p_subject_id
        GROUP BY
            q.created_by,
            p.full_name
    ) x;

    -- Distribusi bobot nilai
    SELECT COALESCE(
        JSONB_AGG(
            JSONB_BUILD_OBJECT(
                'points', x.points,
                'total', x.total
            )
            ORDER BY x.points
        ),
        '[]'::JSONB
    )
    INTO v_points_distribution
    FROM (
        SELECT
            q.points,
            COUNT(*) AS total
        FROM public.questions q
        WHERE
            p_subject_id IS NULL
            OR q.subject_id = p_subject_id
        GROUP BY q.points
    ) x;

    RETURN JSONB_BUILD_OBJECT(
        'total_questions', v_total,
        'active_questions', v_active,
        'inactive_questions', v_inactive,
        'multiple_choice', v_mcq,
        'essay', v_essay,
        'used_questions', v_used,
        'unused_questions', v_unused,
        'questions_needing_revision', v_needs_revision,
        'average_points', ROUND(v_average_points, 2),
        'minimum_points', v_minimum_points,
        'maximum_points', v_maximum_points,
        'by_type', v_by_type,
        'by_status', v_by_status,
        'by_creator', v_by_creator,
        'points_distribution', v_points_distribution,
        'generated_at', NOW()
    );
END;
$$;

-- Batasi akses fungsi hanya untuk backend
REVOKE ALL ON FUNCTION
public.get_exam_question_bank_dashboard_statistics(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_bank_dashboard_statistics(UUID)
TO service_role;

COMMENT ON FUNCTION
public.get_exam_question_bank_dashboard_statistics(UUID)
IS
'Statistik dashboard bank soal berdasarkan mata pelajaran. Khusus backend terpercaya.';
