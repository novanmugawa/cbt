
-- ============================================================
-- 028_EXAM_RESULT_EXPORT.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Menyiapkan data ekspor hasil asesmen.
-- ============================================================


-- ============================================================
-- 1. VIEW DATA EKSPOR NILAI PESERTA
-- ============================================================

CREATE OR REPLACE VIEW public.v_export_exam_results
WITH (security_invoker = true)
AS
SELECT
    ROW_NUMBER() OVER (
      PARTITION BY r.exam_id
      ORDER BY
        r.class_name NULLS LAST,
        r.student_name
    ) AS row_number,

    r.exam_id,
    r.exam_title,

    r.student_number,
    r.student_name,

    r.class_name,
    r.grade_level,

    r.mcq_score,
    r.essay_score,
    r.total_score,
    r.max_score,
    r.score_percentage,

    CASE
      WHEN r.essay_graded = TRUE
        THEN 'Selesai'
      ELSE 'Belum selesai'
    END AS essay_grading_status,

    CASE
      WHEN r.session_status::TEXT = 'auto_submitted'
        THEN 'Otomatis'
      WHEN r.session_status::TEXT = 'submitted'
        THEN 'Manual'
      ELSE 'Belum dikumpulkan'
    END AS submission_type,

    r.finalized_at,
    r.session_status

FROM public.v_exam_result_ranking r;


-- ============================================================
-- 2. VIEW REKAP EKSPOR PER KELAS
-- ============================================================

CREATE OR REPLACE VIEW public.v_export_class_results
WITH (security_invoker = true)
AS
SELECT
    exam_id,
    exam_title,
    class_id,
    class_name,
    grade_level,

    COUNT(*) AS total_students,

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
      WHERE essay_graded = TRUE
    ) AS completed_grading,

    COUNT(*) FILTER (
      WHERE essay_graded = FALSE
    ) AS pending_grading

FROM public.v_exam_result_ranking

WHERE session_status::TEXT IN (
    'submitted',
    'auto_submitted'
)

GROUP BY
    exam_id,
    exam_title,
    class_id,
    class_name,
    grade_level;


-- ============================================================
-- 3. VIEW REKAP EKSPOR PER MATA PELAJARAN
-- ============================================================

CREATE OR REPLACE VIEW public.v_export_subject_results
WITH (security_invoker = true)
AS
SELECT
    exam_id,
    exam_title,
    subject_id,

    COUNT(*) AS total_students,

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
      WHERE essay_graded = TRUE
    ) AS completed_grading,

    COUNT(*) FILTER (
      WHERE essay_graded = FALSE
    ) AS pending_grading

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
-- 4. VIEW EKSPOR PERINGKAT PESERTA
-- ============================================================

CREATE OR REPLACE VIEW public.v_export_exam_ranking
WITH (security_invoker = true)
AS
SELECT
    c.exam_id,
    c.exam_title,

    c.student_number,
    c.student_name,

    c.class_name,
    c.score_percentage,

    c.class_rank,
    s.subject_rank,

    c.class_average,
    s.exam_average,

    c.session_status

FROM public.v_exam_class_ranking c

JOIN public.v_exam_subject_ranking s
    ON s.session_id = c.session_id;


-- ============================================================
-- 5. BATASI AKSES
-- ============================================================

REVOKE ALL ON public.v_export_exam_results
FROM PUBLIC, anon;

REVOKE ALL ON public.v_export_class_results
FROM PUBLIC, anon;

REVOKE ALL ON public.v_export_subject_results
FROM PUBLIC, anon;

REVOKE ALL ON public.v_export_exam_ranking
FROM PUBLIC, anon;


GRANT SELECT ON
    public.v_export_exam_results,
    public.v_export_class_results,
    public.v_export_subject_results,
    public.v_export_exam_ranking
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
