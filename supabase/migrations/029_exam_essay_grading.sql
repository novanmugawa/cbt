
-- ============================================================
-- 029_EXAM_ESSAY_GRADING.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Pendukung proses koreksi jawaban esai.
-- ============================================================


-- ============================================================
-- 1. INDEX ANTREAN KOREKSI
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_answers_essay_queue
ON public.exam_answers (
    session_id,
    graded_at
);


-- ============================================================
-- 2. VIEW ANTREAN KOREKSI ESAI
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_essay_grading_queue
WITH (security_invoker = true)
AS
SELECT
    a.id AS answer_id,
    a.session_id,
    es.exam_id,

    st.id AS student_id,
    st.student_number,
    p.full_name AS student_name,

    c.name AS class_name,

    ex.subject_id,
    ex.title AS exam_title,

    q.id AS question_id,
    q.question_text,
    q.question_media,
    q.essay_rubric,
    q.points AS maximum_points,

    a.answer_data,
    a.awarded_points AS awarded_score,
    a.teacher_feedback,
    a.graded_at,
    a.graded_by,

    CASE
      WHEN a.graded_at IS NULL THEN 'Belum dinilai'
      ELSE 'Sudah dinilai'
    END AS grading_status

FROM public.exam_answers a

JOIN public.exam_sessions es
    ON es.id = a.session_id

JOIN public.exams ex
    ON ex.id = es.exam_id

JOIN public.students st
    ON st.id = es.student_id

JOIN public.profiles p
    ON p.id = st.profile_id

LEFT JOIN public.classes c
    ON c.id = st.class_id

JOIN public.questions q
    ON q.id = a.question_id

WHERE q.question_type::TEXT = 'essay'
  AND es.status::TEXT IN (
      'submitted',
      'auto_submitted'
  );


-- ============================================================
-- 3. VIEW PROGRES KOREKSI ESAI
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_essay_grading_progress
WITH (security_invoker = true)
AS
SELECT
    es.exam_id,
    ex.title AS exam_title,

    COUNT(*) AS total_essay_answers,

    COUNT(*) FILTER (
      WHERE a.graded_at IS NOT NULL
    ) AS graded_answers,

    COUNT(*) FILTER (
      WHERE a.graded_at IS NULL
    ) AS pending_answers,

    ROUND(
      COUNT(*) FILTER (
        WHERE a.graded_at IS NOT NULL
      )::NUMERIC
      / NULLIF(COUNT(*), 0)
      * 100,
      2
    ) AS grading_percentage

FROM public.exam_answers a

JOIN public.exam_sessions es
    ON es.id = a.session_id

JOIN public.exams ex
    ON ex.id = es.exam_id

JOIN public.questions q
    ON q.id = a.question_id

WHERE q.question_type::TEXT = 'essay'
  AND es.status::TEXT IN (
      'submitted',
      'auto_submitted'
  )

GROUP BY
    es.exam_id,
    ex.title;


-- ============================================================
-- 4. VALIDASI SKOR ESAI
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_essay_grading_score()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_max_points NUMERIC;
    v_question_type TEXT;
BEGIN

    SELECT
        q.points,
        q.question_type::TEXT
    INTO
        v_max_points,
        v_question_type
    FROM public.questions q
    WHERE q.id = NEW.question_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Soal tidak ditemukan.';
    END IF;

    IF v_question_type <> 'essay' THEN
        RAISE EXCEPTION 'Jawaban ini bukan soal esai.';
    END IF;

    IF NEW.awarded_points IS NOT NULL
       AND (
          NEW.awarded_points < 0
          OR NEW.awarded_points > v_max_points
       )
    THEN
        RAISE EXCEPTION
          'Nilai harus berada antara 0 dan %.',
          v_max_points;
    END IF;

    RETURN NEW;
END;
$$;


DROP TRIGGER IF EXISTS trg_validate_essay_grading_score
ON public.exam_answers;

CREATE TRIGGER trg_validate_essay_grading_score
BEFORE INSERT OR UPDATE OF awarded_points
ON public.exam_answers
FOR EACH ROW
EXECUTE FUNCTION public.validate_essay_grading_score();


-- ============================================================
-- 5. PERMISSION VIEW
-- ============================================================

REVOKE ALL ON public.v_exam_essay_grading_queue
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_essay_grading_progress
FROM PUBLIC, anon;

GRANT SELECT ON
    public.v_exam_essay_grading_queue,
    public.v_exam_essay_grading_progress
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
