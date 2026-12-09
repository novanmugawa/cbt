
-- ============================================================
-- 027_EXAM_RESULT_RANKING.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Rekapitulasi dan peringkat hasil asesmen.
-- ============================================================


-- ============================================================
-- 1. VIEW HASIL PESERTA
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_result_ranking
WITH (security_invoker = true)
AS
SELECT
    er.id AS result_id,
    es.id AS session_id,
    es.exam_id,

    st.id AS student_id,
    st.student_number,

    p.full_name AS student_name,

    c.id AS class_id,
    c.name AS class_name,
    c.grade_level,

    ex.subject_id,
    ex.title AS exam_title,

    er.mcq_score,
    er.essay_score,
    er.total_score,
    er.max_score,
    er.essay_graded,
    er.finalized_at,

    CASE
      WHEN er.max_score > 0
      THEN ROUND(
        er.total_score / er.max_score * 100,
        2
      )
      ELSE 0
    END AS score_percentage,

    es.status AS session_status

FROM public.exam_results er

JOIN public.exam_sessions es
    ON es.id = er.session_id

JOIN public.exams ex
    ON ex.id = es.exam_id

JOIN public.students st
    ON st.id = es.student_id

JOIN public.profiles p
    ON p.id = st.profile_id

LEFT JOIN public.classes c
    ON c.id = st.class_id;


-- ============================================================
-- 2. VIEW PERINGKAT DALAM KELAS
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_class_ranking
WITH (security_invoker = true)
AS
SELECT
    result.*,

    RANK() OVER (
      PARTITION BY
        result.exam_id,
        result.class_id

      ORDER BY
        result.score_percentage DESC
    ) AS class_rank,

    COUNT(*) OVER (
      PARTITION BY
        result.exam_id,
        result.class_id
    ) AS class_participant_count,

    ROUND(
      AVG(result.score_percentage) OVER (
        PARTITION BY
          result.exam_id,
          result.class_id
      ),
      2
    ) AS class_average

FROM public.v_exam_result_ranking result

WHERE result.session_status::TEXT IN (
    'submitted',
    'auto_submitted'
);


-- ============================================================
-- 3. VIEW PERINGKAT MATA PELAJARAN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_subject_ranking
WITH (security_invoker = true)
AS
SELECT
    result.*,

    RANK() OVER (
      PARTITION BY result.exam_id
      ORDER BY result.score_percentage DESC
    ) AS subject_rank,

    COUNT(*) OVER (
      PARTITION BY result.exam_id
    ) AS exam_participant_count,

    ROUND(
      AVG(result.score_percentage) OVER (
        PARTITION BY result.exam_id
      ),
      2
    ) AS exam_average

FROM public.v_exam_result_ranking result

WHERE result.session_status::TEXT IN (
    'submitted',
    'auto_submitted'
);


-- ============================================================
-- 4. VIEW STATISTIK HASIL ASESMEN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_result_statistics
WITH (security_invoker = true)
AS
SELECT
    exam_id,
    exam_title,
    subject_id,

    COUNT(*) AS total_results,

    COUNT(*) FILTER (
      WHERE essay_graded = TRUE
    ) AS completed_grading,

    COUNT(*) FILTER (
      WHERE essay_graded = FALSE
    ) AS pending_grading,

    ROUND(
      AVG(score_percentage),
      2
    ) AS average_score,

    ROUND(
      MAX(score_percentage),
      2
    ) AS highest_score,

    ROUND(
      MIN(score_percentage),
      2
    ) AS lowest_score,

    COUNT(*) FILTER (
      WHERE score_percentage >= 75
    ) AS students_passed,

    COUNT(*) FILTER (
      WHERE score_percentage < 75
    ) AS students_not_passed

FROM public.v_exam_result_ranking

WHERE session_status::TEXT IN (
    'submitted',
    'auto_submitted'
)

GROUP BY
    exam_id,
    exam_title,
    subject_id;


-- ============================================================
-- 5. VIEW STATISTIK PER KELAS
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_class_statistics
WITH (security_invoker = true)
AS
SELECT
    exam_id,
    exam_title,
    class_id,
    class_name,

    COUNT(*) AS total_participants,

    ROUND(
      AVG(score_percentage),
      2
    ) AS average_score,

    ROUND(
      MAX(score_percentage),
      2
    ) AS highest_score,

    ROUND(
      MIN(score_percentage),
      2
    ) AS lowest_score,

    COUNT(*) FILTER (
      WHERE score_percentage >= 75
    ) AS passed_count,

    COUNT(*) FILTER (
      WHERE score_percentage < 75
    ) AS failed_count

FROM public.v_exam_result_ranking

WHERE session_status::TEXT IN (
    'submitted',
    'auto_submitted'
)

GROUP BY
    exam_id,
    exam_title,
    class_id,
    class_name;


-- ============================================================
-- 6. PERMISSION VIEW
-- ============================================================

REVOKE ALL ON public.v_exam_result_ranking
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_class_ranking
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_subject_ranking
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_result_statistics
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_class_statistics
FROM PUBLIC, anon;


GRANT SELECT ON
    public.v_exam_result_ranking,
    public.v_exam_class_ranking,
    public.v_exam_subject_ranking,
    public.v_exam_result_statistics,
    public.v_exam_class_statistics
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
