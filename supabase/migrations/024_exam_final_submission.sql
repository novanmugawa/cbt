
-- ============================================================
-- 024_EXAM_FINAL_SUBMISSION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Validasi tambahan pengumpulan akhir.
-- Fungsi utama submit_exam_answers_atomic()
-- sudah dibuat pada migration 004.
-- ============================================================


-- ============================================================
-- 1. INDEX UNTUK PENGUMPULAN AKHIR
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_answers_session_question
ON public.exam_answers (
  session_id,
  question_id
);

CREATE INDEX IF NOT EXISTS idx_exam_results_session
ON public.exam_results (
  session_id
);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_submitted
ON public.exam_sessions (
  status,
  submitted_at
);


-- ============================================================
-- 2. FUNCTION VALIDASI KELENGKAPAN PENGUMPULAN
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_exam_final_submission(
  p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;

  v_total_questions INTEGER;
  v_answered_questions INTEGER;
  v_unanswered_questions INTEGER;
  v_essay_questions INTEGER;
BEGIN

  -- Ambil data sesi.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  -- Sesi harus masih berjalan.
  IF v_session.status::TEXT <> 'in_progress' THEN
    RAISE EXCEPTION
      'Sesi tidak dapat dikumpulkan. Status: %',
      v_session.status;
  END IF;

  -- Periksa jumlah soal.
  SELECT COUNT(*)
  INTO v_total_questions
  FROM public.exam_question_orders
  WHERE session_id = p_session_id;

  -- Periksa jawaban yang sudah tersimpan.
  SELECT COUNT(*)
  INTO v_answered_questions
  FROM public.exam_answers ea
  WHERE ea.session_id = p_session_id
    AND ea.answer_data IS NOT NULL
    AND ea.answer_data <> 'null'::JSONB;

  -- Hitung soal esai.
  SELECT COUNT(*)
  INTO v_essay_questions
  FROM public.exam_question_orders eqo
  JOIN public.questions q
    ON q.id = eqo.question_id
  WHERE eqo.session_id = p_session_id
    AND q.question_type::TEXT = 'essay';

  v_unanswered_questions :=
    GREATEST(
      0,
      v_total_questions - v_answered_questions
    );

  RETURN jsonb_build_object(
    'success', TRUE,
    'session_id', p_session_id,
    'total_questions', v_total_questions,
    'answered_questions', v_answered_questions,
    'unanswered_questions', v_unanswered_questions,
    'essay_questions', v_essay_questions,
    'ready_to_submit', TRUE
  );

END;
$$;


-- ============================================================
-- 3. FUNCTION RINGKASAN HASIL SETELAH PENGUMPULAN
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_exam_submission_status(
  p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_result public.exam_results%ROWTYPE;
BEGIN

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  IF v_session.status::TEXT NOT IN (
    'submitted',
    'auto_submitted'
  ) THEN
    RAISE EXCEPTION 'Asesmen belum dikumpulkan.';
  END IF;

  SELECT *
  INTO v_result
  FROM public.exam_results
  WHERE session_id = p_session_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'session_id', v_session.id,
    'session_status', v_session.status::TEXT,
    'submitted_at', v_session.submitted_at,
    'result_available', FOUND,
    'essay_graded',
      COALESCE(v_result.essay_graded, FALSE)
  );

END;
$$;


-- ============================================================
-- 4. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.validate_exam_final_submission(UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_exam_submission_status(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.validate_exam_final_submission(UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.get_exam_submission_status(UUID)
TO service_role;


-- ============================================================
-- 5. VIEW MONITORING PENGUMPULAN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_submission_overview
WITH (security_invoker = true)
AS
SELECT
  e.id AS exam_id,
  e.title AS exam_title,

  COUNT(es.id) AS total_sessions,

  COUNT(es.id) FILTER (
    WHERE es.status::TEXT = 'submitted'
  ) AS submitted_sessions,

  COUNT(es.id) FILTER (
    WHERE es.status::TEXT = 'auto_submitted'
  ) AS auto_submitted_sessions,

  COUNT(es.id) FILTER (
    WHERE es.status::TEXT = 'in_progress'
  ) AS ongoing_sessions,

  COUNT(es.id) FILTER (
    WHERE es.status::TEXT = 'locked'
  ) AS locked_sessions

FROM public.exams e

LEFT JOIN public.exam_sessions es
  ON es.exam_id = e.id

GROUP BY
  e.id,
  e.title;


REVOKE ALL ON public.v_exam_submission_overview
FROM PUBLIC, anon;

GRANT SELECT ON public.v_exam_submission_overview
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
