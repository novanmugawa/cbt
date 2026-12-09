
-- =========================================================
-- 045 EXAM QUESTION BANK EXPORT
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================
-- Menyiapkan data bank soal untuk ekspor Excel.
-- Akses hanya melalui backend terpercaya.
-- =========================================================

CREATE OR REPLACE FUNCTION
public.export_exam_question_bank(
    p_subject_id UUID DEFAULT NULL,
    p_question_type TEXT DEFAULT NULL,
    p_is_active BOOLEAN DEFAULT NULL,
    p_created_by UUID DEFAULT NULL,
    p_search TEXT DEFAULT NULL,
    p_limit INTEGER DEFAULT 1000,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    question_id UUID,
    subject_id UUID,
    question_type TEXT,
    question_text TEXT,
    question_media JSONB,
    explanation TEXT,
    points NUMERIC,
    essay_rubric JSONB,
    is_active BOOLEAN,
    options JSONB,
    created_by UUID,
    creator_name TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_question_type IS NOT NULL
       AND p_question_type NOT IN ('multiple_choice', 'essay') THEN
        RAISE EXCEPTION 'Jenis soal tidak valid';
    END IF;

    IF p_limit IS NOT NULL AND p_limit < 1 THEN
        RAISE EXCEPTION 'Batas data harus lebih dari nol';
    END IF;

    IF p_offset IS NOT NULL AND p_offset < 0 THEN
        RAISE EXCEPTION 'Offset tidak boleh negatif';
    END IF;

    RETURN QUERY
    SELECT
        q.id AS question_id,
        q.subject_id,
        q.question_type::TEXT,
        q.question_text,
        q.question_media,
        q.explanation,
        q.points,
        q.essay_rubric,
        q.is_active,

        CASE
            WHEN q.question_type::TEXT = 'multiple_choice'
            THEN COALESCE(
                (
                    SELECT JSONB_AGG(
                        JSONB_BUILD_OBJECT(
                            'option_id', qo.id,
                            'label', qo.option_label,
                            'text', qo.option_text,
                            'media', qo.option_media,
                            'is_correct', qo.is_correct,
                            'sort_order', qo.sort_order
                        )
                        ORDER BY qo.sort_order, qo.option_label
                    )
                    FROM public.question_options qo
                    WHERE qo.question_id = q.id
                ),
                '[]'::JSONB
            )
            ELSE '[]'::JSONB
        END AS options,

        q.created_by,
        COALESCE(p.full_name, 'Tidak diketahui') AS creator_name,
        q.created_at,
        q.updated_at

    FROM public.questions q

    LEFT JOIN public.profiles p
        ON p.id = q.created_by

    WHERE
        (p_subject_id IS NULL OR q.subject_id = p_subject_id)
        AND
        (p_question_type IS NULL
            OR q.question_type::TEXT = p_question_type)
        AND
        (p_is_active IS NULL OR q.is_active = p_is_active)
        AND
        (p_created_by IS NULL OR q.created_by = p_created_by)
        AND
        (
            p_search IS NULL
            OR BTRIM(p_search) = ''
            OR q.question_text ILIKE
                '%' || BTRIM(p_search) || '%'
        )

    ORDER BY q.created_at DESC, q.id

    LIMIT LEAST(COALESCE(p_limit, 1000), 5000)
    OFFSET COALESCE(p_offset, 0);
END;
$$;

-- Hanya backend yang boleh menjalankan fungsi ekspor.
REVOKE ALL ON FUNCTION
public.export_exam_question_bank(
    UUID, TEXT, BOOLEAN, UUID, TEXT, INTEGER, INTEGER
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.export_exam_question_bank(
    UUID, TEXT, BOOLEAN, UUID, TEXT, INTEGER, INTEGER
)
TO service_role;

COMMENT ON FUNCTION
public.export_exam_question_bank(
    UUID, TEXT, BOOLEAN, UUID, TEXT, INTEGER, INTEGER
)
IS
'Mengambil data bank soal beserta pilihan dan kunci jawaban untuk proses ekspor backend.';
