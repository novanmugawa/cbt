
-- ============================================================
-- 036 - EXAM QUESTION BANK DUPLICATE DETECTION
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- ============================================================

-- Requires pg_trgm from migration 033.

-- ------------------------------------------------------------
-- 1. EXACT DUPLICATE DETECTION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.find_exact_duplicate_questions(
    p_subject_id UUID,
    p_question_text TEXT,
    p_exclude_question_id UUID DEFAULT NULL
)
RETURNS TABLE (
    question_id UUID,
    subject_id UUID,
    question_text TEXT,
    question_type TEXT,
    is_active BOOLEAN,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_normalized_text TEXT;
BEGIN
    IF p_subject_id IS NULL THEN
        RAISE EXCEPTION 'Mata pelajaran wajib dipilih';
    END IF;

    IF p_question_text IS NULL
       OR LENGTH(TRIM(p_question_text)) < 5 THEN
        RAISE EXCEPTION 'Teks soal minimal 5 karakter';
    END IF;

    v_normalized_text :=
        LOWER(
            REGEXP_REPLACE(
                TRIM(p_question_text),
                '\s+',
                ' ',
                'g'
            )
        );

    RETURN QUERY
    SELECT
        q.id,
        q.subject_id,
        q.question_text,
        q.question_type::TEXT,
        q.is_active,
        q.created_at
    FROM public.questions q
    WHERE q.subject_id = p_subject_id
      AND q.id IS DISTINCT FROM p_exclude_question_id
      AND LOWER(
          REGEXP_REPLACE(
              TRIM(q.question_text),
              '\s+',
              ' ',
              'g'
          )
      ) = v_normalized_text
    ORDER BY q.created_at DESC;
END;
$$;


-- ------------------------------------------------------------
-- 2. SIMILAR QUESTION DETECTION
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.find_similar_exam_questions(
    p_subject_id UUID,
    p_question_text TEXT,
    p_similarity_threshold NUMERIC DEFAULT 0.65,
    p_exclude_question_id UUID DEFAULT NULL,
    p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
    question_id UUID,
    question_text TEXT,
    question_type TEXT,
    similarity_score NUMERIC,
    is_active BOOLEAN,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_threshold NUMERIC;
    v_limit INTEGER;
    v_search TEXT;
BEGIN
    IF p_subject_id IS NULL THEN
        RAISE EXCEPTION 'Mata pelajaran wajib dipilih';
    END IF;

    IF p_question_text IS NULL
       OR LENGTH(TRIM(p_question_text)) < 5 THEN
        RAISE EXCEPTION 'Teks soal minimal 5 karakter';
    END IF;

    IF LENGTH(p_question_text) > 10000 THEN
        RAISE EXCEPTION 'Teks soal terlalu panjang';
    END IF;

    v_threshold :=
        LEAST(
            GREATEST(COALESCE(p_similarity_threshold, 0.65), 0.1),
            1.0
        );

    v_limit :=
        LEAST(
            GREATEST(COALESCE(p_limit, 10), 1),
            50
        );

    v_search := TRIM(p_question_text);

    RETURN QUERY
    SELECT
        q.id,
        q.question_text,
        q.question_type::TEXT,
        similarity(q.question_text, v_search)::NUMERIC,
        q.is_active,
        q.created_at
    FROM public.questions q
    WHERE q.subject_id = p_subject_id
      AND q.id IS DISTINCT FROM p_exclude_question_id
      AND similarity(q.question_text, v_search) >= v_threshold
    ORDER BY
        similarity(q.question_text, v_search) DESC,
        q.created_at DESC
    LIMIT v_limit;
END;
$$;


-- ------------------------------------------------------------
-- 3. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.find_exact_duplicate_questions(UUID, TEXT, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.find_similar_exam_questions(UUID, TEXT, NUMERIC, UUID, INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.find_exact_duplicate_questions(UUID, TEXT, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.find_similar_exam_questions(UUID, TEXT, NUMERIC, UUID, INTEGER)
TO service_role;


-- ------------------------------------------------------------
-- 4. DOCUMENTATION
-- ------------------------------------------------------------

COMMENT ON FUNCTION
public.find_exact_duplicate_questions(UUID, TEXT, UUID)
IS 'Finds exact duplicate question text within the same subject.';

COMMENT ON FUNCTION
public.find_similar_exam_questions(UUID, TEXT, NUMERIC, UUID, INTEGER)
IS 'Finds similar question text using pg_trgm similarity scoring.';


-- ============================================================
-- END OF MIGRATION 036
-- ============================================================
