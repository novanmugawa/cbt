-- ============================================================
-- 087_GRADE_ESSAY_ATOMIC
-- Saves an essay grade, recalculates the session result, and
-- writes the audit record in one database transaction.
-- Intended caller: exam-grade Edge Function using service_role.
-- ============================================================

CREATE OR REPLACE FUNCTION public.grade_essay_atomic(
  p_session_id UUID,
  p_question_id UUID,
  p_awarded_points NUMERIC,
  p_feedback TEXT,
  p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_session public.exam_sessions%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_question public.questions%ROWTYPE;
  v_answer public.exam_answers%ROWTYPE;
  v_mcq_score NUMERIC := 0;
  v_essay_score NUMERIC := 0;
  v_max_score NUMERIC := 0;
  v_essay_count INTEGER := 0;
  v_graded_essay_count INTEGER := 0;
  v_essay_graded BOOLEAN := FALSE;
  v_now TIMESTAMPTZ;
BEGIN
  IF p_session_id IS NULL
     OR p_question_id IS NULL
     OR p_actor_profile_id IS NULL
     OR p_awarded_points IS NULL
     OR p_awarded_points < 0 THEN
    RAISE EXCEPTION 'Parameter koreksi esai tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  IF p_feedback IS NOT NULL AND length(p_feedback) > 3000 THEN
    RAISE EXCEPTION 'Umpan balik maksimal 3.000 karakter.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_actor
    FROM public.profiles
   WHERE id = p_actor_profile_id
     AND is_active = TRUE;

  IF NOT FOUND OR v_actor.role::TEXT NOT IN ('admin', 'teacher') THEN
    RAISE EXCEPTION 'Akun tidak memiliki kewenangan mengoreksi esai.'
      USING ERRCODE = '42501';
  END IF;

  -- Serializes grading operations for the same participant session.
  SELECT *
    INTO v_session
    FROM public.exam_sessions
   WHERE id = p_session_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi ujian tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_session.status::TEXT NOT IN ('submitted', 'auto_submitted', 'expired') THEN
    RAISE EXCEPTION 'Koreksi hanya dapat dilakukan setelah ujian selesai.'
      USING ERRCODE = '55000';
  END IF;

  SELECT *
    INTO v_exam
    FROM public.exams
   WHERE id = v_session.exam_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data ujian tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_actor.role::TEXT = 'teacher'
     AND NOT EXISTS (
       SELECT 1
         FROM public.teacher_subjects ts
        WHERE ts.teacher_profile_id = p_actor_profile_id
          AND ts.subject_id = v_exam.subject_id
     ) THEN
    RAISE EXCEPTION 'Guru tidak ditugaskan pada mata pelajaran ini.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.exam_question_orders qo
     WHERE qo.session_id = p_session_id
       AND qo.question_id = p_question_id
  ) THEN
    RAISE EXCEPTION 'Soal tidak termasuk dalam sesi ujian ini.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_question
    FROM public.questions
   WHERE id = p_question_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Soal tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_question.question_type::TEXT <> 'essay'
     OR v_question.subject_id <> v_exam.subject_id THEN
    RAISE EXCEPTION 'Soal bukan esai atau mata pelajarannya tidak sesuai.'
      USING ERRCODE = '22023';
  END IF;

  IF p_awarded_points > v_question.points THEN
    RAISE EXCEPTION 'Nilai melebihi poin maksimal soal (%).', v_question.points
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_answer
    FROM public.exam_answers
   WHERE session_id = p_session_id
     AND question_id = p_question_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jawaban esai peserta belum tersedia.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Capture authoritative database time only after both session and answer
  -- row locks are acquired, keeping grading timestamps accurate under contention.
  v_now := clock_timestamp();

  UPDATE public.exam_answers
     SET awarded_points = p_awarded_points,
         graded_by = p_actor_profile_id,
         graded_at = v_now,
         teacher_feedback = NULLIF(btrim(COALESCE(p_feedback, '')), ''),
         updated_at = v_now
   WHERE id = v_answer.id;

  -- Recalculate using all questions assigned to this session and all saved answers.
  SELECT
    COALESCE(SUM(
      CASE WHEN q.question_type::TEXT = 'mcq'
           THEN COALESCE(a.awarded_points, 0)
           ELSE 0 END
    ), 0),
    COALESCE(SUM(
      CASE WHEN q.question_type::TEXT = 'essay'
           THEN COALESCE(a.awarded_points, 0)
           ELSE 0 END
    ), 0),
    COALESCE(SUM(q.points), 0),
    COUNT(*) FILTER (
      WHERE q.question_type::TEXT = 'essay'
        AND a.id IS NOT NULL
    ),
    COUNT(*) FILTER (
      WHERE q.question_type::TEXT = 'essay'
        AND a.id IS NOT NULL
        AND a.graded_at IS NOT NULL
        AND a.awarded_points IS NOT NULL
    )
  INTO
    v_mcq_score,
    v_essay_score,
    v_max_score,
    v_essay_count,
    v_graded_essay_count
  FROM public.exam_question_orders qo
  JOIN public.questions q
    ON q.id = qo.question_id
  LEFT JOIN public.exam_answers a
    ON a.session_id = qo.session_id
   AND a.question_id = qo.question_id
  WHERE qo.session_id = p_session_id;

  v_essay_graded :=
    v_essay_count = 0
    OR v_graded_essay_count = v_essay_count;

  INSERT INTO public.exam_results (
    session_id,
    mcq_score,
    essay_score,
    total_score,
    max_score,
    essay_graded,
    finalized_at,
    updated_at
  )
  VALUES (
    p_session_id,
    v_mcq_score,
    v_essay_score,
    v_mcq_score + v_essay_score,
    v_max_score,
    v_essay_graded,
    CASE WHEN v_essay_graded THEN v_now ELSE NULL END,
    v_now
  )
  ON CONFLICT (session_id)
  DO UPDATE SET
    mcq_score = EXCLUDED.mcq_score,
    essay_score = EXCLUDED.essay_score,
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    essay_graded = EXCLUDED.essay_graded,
    finalized_at = EXCLUDED.finalized_at,
    updated_at = EXCLUDED.updated_at;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details
  )
  VALUES (
    p_actor_profile_id,
    'grade_essay',
    'exam_answers',
    v_answer.id::TEXT,
    jsonb_build_object(
      'session_id', p_session_id,
      'exam_id', v_session.exam_id,
      'question_id', p_question_id,
      'student_id', v_session.student_id,
      'awarded_points', p_awarded_points,
      'maximum_points', v_question.points
    )
  );

  RETURN jsonb_build_object(
    'session_id', p_session_id,
    'question_id', p_question_id,
    'answer_id', v_answer.id,
    'awarded_points', p_awarded_points,
    'maximum_points', v_question.points,
    'mcq_score', v_mcq_score,
    'essay_score', v_essay_score,
    'total_score', v_mcq_score + v_essay_score,
    'max_score', v_max_score,
    'essay_graded', v_essay_graded,
    'graded_essay_count', v_graded_essay_count,
    'essay_count', v_essay_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.grade_essay_atomic(UUID, UUID, NUMERIC, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grade_essay_atomic(UUID, UUID, NUMERIC, TEXT, UUID)
  TO service_role;

COMMENT ON FUNCTION public.grade_essay_atomic(UUID, UUID, NUMERIC, TEXT, UUID)
  IS 'Atomically grades one submitted essay answer, recalculates exam_results, and records audit_logs.';

-- ============================================================
-- END 087
-- ============================================================
