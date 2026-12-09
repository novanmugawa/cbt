
-- ============================================================
-- 033_EXAM_QUESTION_BANK_MANAGEMENT.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Pengelolaan bank soal CBT ASTS.
-- ============================================================


-- ============================================================
-- 1. INDEX PENCARIAN BANK SOAL
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_questions_subject_type_active
ON public.questions (
    subject_id,
    question_type,
    is_active
);

CREATE INDEX IF NOT EXISTS idx_questions_created_at
ON public.questions (
    created_at DESC
);


-- ============================================================
-- 2. VIEW BANK SOAL
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_question_bank
WITH (security_invoker = true)
AS
SELECT
    q.id AS question_id,

    q.subject_id,
    q.question_type,

    q.question_text,
    q.question_media,
    q.explanation,
    q.points,
    q.essay_rubric,

    q.is_active,

    q.created_by,
    p.full_name AS creator_name,

    q.created_at,
    q.updated_at,

    COUNT(DISTINCT qo.id) AS option_count,

    COUNT(DISTINCT qo.id) FILTER (
        WHERE qo.is_correct = TRUE
    ) AS correct_option_count,

    COUNT(DISTINCT eqo.session_id) AS session_usage_count

FROM public.questions q

LEFT JOIN public.profiles p
    ON p.id = q.created_by

LEFT JOIN public.question_options qo
    ON qo.question_id = q.id

LEFT JOIN public.exam_question_orders eqo
    ON eqo.question_id = q.id

GROUP BY
    q.id,
    p.full_name;


-- ============================================================
-- 3. VIEW STATISTIK BANK SOAL
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_question_bank_statistics
WITH (security_invoker = true)
AS
SELECT
    q.subject_id,

    COUNT(*) AS total_questions,

    COUNT(*) FILTER (
        WHERE q.question_type::TEXT = 'multiple_choice'
    ) AS multiple_choice_count,

    COUNT(*) FILTER (
        WHERE q.question_type::TEXT = 'essay'
    ) AS essay_count,

    COUNT(*) FILTER (
        WHERE q.is_active = TRUE
    ) AS active_questions,

    COUNT(*) FILTER (
        WHERE q.is_active = FALSE
    ) AS inactive_questions,

    ROUND(
        AVG(q.points),
        2
    ) AS average_points

FROM public.questions q

GROUP BY q.subject_id;


-- ============================================================
-- 4. VIEW SOAL YANG PERNAH DIGUNAKAN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_question_usage
WITH (security_invoker = true)
AS
SELECT
    q.id AS question_id,
    q.subject_id,
    q.question_type,
    q.question_text,

    COUNT(DISTINCT eqo.session_id) AS total_sessions_used,

    COUNT(DISTINCT es.exam_id) AS total_exams_used,

    MAX(es.started_at) AS last_used_at

FROM public.questions q

LEFT JOIN public.exam_question_orders eqo
    ON eqo.question_id = q.id

LEFT JOIN public.exam_sessions es
    ON es.id = eqo.session_id

GROUP BY
    q.id,
    q.subject_id,
    q.question_type,
    q.question_text;


-- ============================================================
-- 5. INDEX UNTUK PENCARIAN TEKS
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_questions_text_search
ON public.questions
USING GIN (
    question_text gin_trgm_ops
);


-- ============================================================
-- 6. PERMISSION VIEW
-- ============================================================

REVOKE ALL ON public.v_exam_question_bank
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_question_bank_statistics
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_question_usage
FROM PUBLIC, anon;


GRANT SELECT ON
    public.v_exam_question_bank,
    public.v_exam_question_bank_statistics,
    public.v_exam_question_usage
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
