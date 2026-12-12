-- ============================================================
-- 085_SUBMIT_EXAM_ANSWERS_ATOMIC
-- Saves final answers, calculates MCQ score, creates result, and
-- finalizes the session in one transaction.
-- Intended caller: exam-submit Edge Function with service_role.
-- ============================================================

CREATE OR REPLACE FUNCTION public.submit_exam_answers_atomic(
  p_session_id UUID,
  p_actor_profile_id UUID,
  p_answers JSONB,
  p_submit_type TEXT DEFAULT 'manual'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_session public.exam_sessions%ROWTYPE;
  v_student public.students%ROWTYPE;
  v_question RECORD;
  v_answer JSONB;
  v_answer_data JSONB;
  v_question_id UUID;
  v_selected_option_id UUID;
  v_question_type TEXT;
  v_is_correct BOOLEAN;
  v_is_doubtful BOOLEAN;
  v_awarded_points NUMERIC;
  v_mcq_score NUMERIC := 0;
  v_essay_score NUMERIC := 0;
  v_max_score NUMERIC := 0;
  v_question_count INTEGER := 0;
  v_essay_count INTEGER := 0;
  v_pending_essay_count INTEGER := 0;
  v_essay_graded BOOLEAN := FALSE;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_final_status public.session_status;
  v_existing public.exam_results%ROWTYPE;
BEGIN
  IF p_session_id IS NULL OR p_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'Parameter pengumpulan jawaban tidak lengkap.'
      USING ERRCODE = '22023';
  END IF;

  IF p_submit_type IS NULL OR p_submit_type NOT IN ('manual', 'auto') THEN
    RAISE EXCEPTION 'Jenis pengumpulan jawaban tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array' THEN
    RAISE EXCEPTION 'Daftar jawaban harus berupa array JSON.'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_answers) > 200 THEN
    RAISE EXCEPTION 'Jumlah jawaban melebihi batas.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item(value)
    GROUP BY item.value ->> 'questionId'
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Terdapat jawaban soal duplikat.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_actor
  FROM public.profiles
  WHERE id = p_actor_profile_id
  FOR SHARE;

  IF NOT FOUND
     OR v_actor.role::TEXT <> 'student'
     OR v_actor.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Akun peserta tidak aktif atau tidak berwenang.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi ujian tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_student
  FROM public.students
  WHERE id = v_session.student_id
  FOR SHARE;

  IF NOT FOUND
     OR v_student.profile_id IS DISTINCT FROM p_actor_profile_id
     OR v_student.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Peserta tidak memiliki sesi ujian ini.'
      USING ERRCODE = '42501';
  END IF;

  -- Idempotent response for a network retry after successful submission.
  IF v_session.status::TEXT IN ('submitted', 'auto_submitted') THEN
    SELECT *
    INTO v_existing
    FROM public.exam_results
    WHERE session_id = v_session.id;

    RETURN jsonb_build_object(
      'success', true,
      'status', v_session.status::TEXT,
      'mcqScore', COALESCE(v_existing.mcq_score, 0),
      'essayScore', COALESCE(v_existing.essay_score, 0),
      'totalScore', COALESCE(v_existing.total_score, 0),
      'maxScore', COALESCE(v_existing.max_score, 0),
      'essayGraded', COALESCE(v_existing.essay_graded, false),
      'questionCount', (
        SELECT COUNT(*)
        FROM public.exam_question_orders
        WHERE session_id = v_session.id
      ),
      'alreadySubmitted', true
    );
  END IF;

  IF v_session.status::TEXT <> 'started' THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Sesi ujian tidak dapat menerima pengumpulan jawaban.',
      'status', v_session.status::TEXT
    );
  END IF;

  IF v_session.deadline_at IS NULL THEN
    RAISE EXCEPTION 'Batas waktu sesi belum ditetapkan.'
      USING ERRCODE = '55000';
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE q.question_type::TEXT = 'essay')::INTEGER,
    COALESCE(SUM(q.points), 0)
  INTO v_question_count, v_essay_count, v_max_score
  FROM public.exam_question_orders AS qo
  JOIN public.questions AS q ON q.id = qo.question_id
  WHERE qo.session_id = v_session.id;

  IF v_question_count = 0 THEN
    RAISE EXCEPTION 'Daftar soal sesi tidak ditemukan.'
      USING ERRCODE = '55000';
  END IF;

  -- Validate every submitted answer against the immutable session order.
  FOR v_answer IN
    SELECT value FROM jsonb_array_elements(p_answers)
  LOOP
    IF COALESCE(jsonb_typeof(v_answer), '') <> 'object'
       OR COALESCE(v_answer ->> 'questionId', '') !~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
      RAISE EXCEPTION 'Format salah satu jawaban tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    v_question_id := (v_answer ->> 'questionId')::UUID;
    v_answer_data := v_answer -> 'answerData';

    IF COALESCE(jsonb_typeof(v_answer_data), '') <> 'object' THEN
      RAISE EXCEPTION 'Data jawaban harus berupa objek JSON.'
        USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_object_keys(v_answer_data) AS keys(key_name)
      WHERE keys.key_name NOT IN ('selected_option_id', 'text')
    ) THEN
      RAISE EXCEPTION 'Data jawaban mengandung properti yang tidak diizinkan.'
        USING ERRCODE = '22023';
    END IF;

    SELECT q.question_type::TEXT, q.points
    INTO v_question_type, v_awarded_points
    FROM public.exam_question_orders AS qo
    JOIN public.questions AS q ON q.id = qo.question_id
    WHERE qo.session_id = v_session.id
      AND qo.question_id = v_question_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Jawaban berisi soal yang bukan bagian dari sesi ujian.'
        USING ERRCODE = '22023';
    END IF;

    IF v_answer ? 'isDoubtful'
       AND jsonb_typeof(v_answer -> 'isDoubtful') <> 'boolean' THEN
      RAISE EXCEPTION 'Penanda jawaban ragu-ragu tidak valid.'
        USING ERRCODE = '22023';
    END IF;
    v_is_doubtful := COALESCE((v_answer ->> 'isDoubtful')::BOOLEAN, FALSE);

    IF v_question_type = 'mcq' THEN
      IF COALESCE(v_answer_data ->> 'selected_option_id', '') !~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
         OR v_answer_data ? 'text' THEN
        RAISE EXCEPTION 'Format jawaban pilihan ganda tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_selected_option_id := (v_answer_data ->> 'selected_option_id')::UUID;

      SELECT opt.is_correct
      INTO v_is_correct
      FROM public.exam_option_orders AS oo
      JOIN public.question_options AS opt
        ON opt.id = oo.option_id
       AND opt.question_id = oo.question_id
      WHERE oo.session_id = v_session.id
        AND oo.question_id = v_question_id
        AND oo.option_id = v_selected_option_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilihan jawaban tidak termasuk opsi yang diberikan pada sesi ini.'
          USING ERRCODE = '22023';
      END IF;

      v_awarded_points := CASE
        WHEN v_is_correct IS TRUE THEN v_awarded_points
        ELSE 0
      END;
      v_mcq_score := v_mcq_score + v_awarded_points;
    ELSIF v_question_type = 'essay' THEN
      IF NOT (v_answer_data ? 'text')
         OR jsonb_typeof(v_answer_data -> 'text') <> 'string'
         OR LENGTH(v_answer_data ->> 'text') > 20000
         OR v_answer_data ? 'selected_option_id' THEN
        RAISE EXCEPTION 'Format jawaban esai tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_is_correct := NULL;
      v_awarded_points := NULL;
    ELSE
      RAISE EXCEPTION 'Jenis soal sesi tidak dikenali.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.exam_answers (
      session_id,
      question_id,
      answer_data,
      is_doubtful,
      is_correct,
      awarded_points,
      submitted_at
    )
    VALUES (
      v_session.id,
      v_question_id,
      v_answer_data,
      v_is_doubtful,
      v_is_correct,
      v_awarded_points,
      v_now
    )
    ON CONFLICT (session_id, question_id) DO UPDATE
    SET
      answer_data = EXCLUDED.answer_data,
      is_doubtful = EXCLUDED.is_doubtful,
      is_correct = EXCLUDED.is_correct,
      awarded_points = EXCLUDED.awarded_points,
      submitted_at = EXCLUDED.submitted_at,
      updated_at = v_now;
  END LOOP;

  SELECT COUNT(*)::INTEGER
  INTO v_pending_essay_count
  FROM public.exam_answers AS answer
  JOIN public.questions AS question ON question.id = answer.question_id
  WHERE answer.session_id = v_session.id
    AND question.question_type::TEXT = 'essay'
    AND answer.graded_at IS NULL;

  -- Unanswered essay questions have no answer row and do not require grading.
  v_essay_graded := (v_pending_essay_count = 0);
  v_final_status := CASE
    WHEN p_submit_type = 'auto' OR v_now >= v_session.deadline_at
      THEN 'auto_submitted'::public.session_status
    ELSE 'submitted'::public.session_status
  END;

  INSERT INTO public.exam_results (
    session_id,
    mcq_score,
    essay_score,
    total_score,
    max_score,
    essay_graded,
    finalized_at
  )
  VALUES (
    v_session.id,
    v_mcq_score,
    v_essay_score,
    v_mcq_score + v_essay_score,
    v_max_score,
    v_essay_graded,
    CASE WHEN v_essay_graded THEN v_now ELSE NULL END
  )
  ON CONFLICT (session_id) DO UPDATE
  SET
    mcq_score = EXCLUDED.mcq_score,
    essay_score = EXCLUDED.essay_score,
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    essay_graded = EXCLUDED.essay_graded,
    finalized_at = EXCLUDED.finalized_at,
    updated_at = v_now;

  UPDATE public.exam_sessions
  SET
    status = v_final_status,
    submitted_at = v_now,
    last_heartbeat_at = v_now
  WHERE id = v_session.id;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details
  )
  VALUES (
    p_actor_profile_id,
    CASE WHEN v_final_status = 'auto_submitted'::public.session_status
      THEN 'auto_submit_exam'
      ELSE 'submit_exam'
    END,
    'exam_sessions',
    v_session.id::TEXT,
    jsonb_build_object(
      'exam_id', v_session.exam_id,
      'student_id', v_session.student_id,
      'answer_count', jsonb_array_length(p_answers),
      'question_count', v_question_count,
      'mcq_score', v_mcq_score,
      'max_score', v_max_score,
      'status', v_final_status::TEXT
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_final_status::TEXT,
    'mcqScore', v_mcq_score,
    'essayScore', v_essay_score,
    'totalScore', v_mcq_score + v_essay_score,
    'maxScore', v_max_score,
    'essayGraded', v_essay_graded,
    'questionCount', v_question_count,
    'alreadySubmitted', false
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
TO service_role;

COMMENT ON FUNCTION public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT) IS
'Validates participant ownership and session question/option membership, scores MCQ answers server-side, saves answers/results, and finalizes the session atomically. Service role only.';

-- ============================================================
-- END 085
-- ============================================================
 THEN
      RAISE EXCEPTION 'Format salah satu jawaban tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    v_question_id := (v_answer ->> 'questionId')::UUID;
    v_answer_data := v_answer -> 'answerData';

    IF COALESCE(jsonb_typeof(v_answer_data), '') <> 'object' THEN
      RAISE EXCEPTION 'Data jawaban harus berupa objek JSON.'
        USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_object_keys(v_answer_data) AS keys(key_name)
      WHERE keys.key_name NOT IN ('selected_option_id', 'text')
    ) THEN
      RAISE EXCEPTION 'Data jawaban mengandung properti yang tidak diizinkan.'
        USING ERRCODE = '22023';
    END IF;

    SELECT q.question_type::TEXT, q.points
    INTO v_question_type, v_awarded_points
    FROM public.exam_question_orders AS qo
    JOIN public.questions AS q ON q.id = qo.question_id
    WHERE qo.session_id = v_session.id
      AND qo.question_id = v_question_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Jawaban berisi soal yang bukan bagian dari sesi ujian.'
        USING ERRCODE = '22023';
    END IF;

    IF v_answer ? 'isDoubtful'
       AND jsonb_typeof(v_answer -> 'isDoubtful') <> 'boolean' THEN
      RAISE EXCEPTION 'Penanda jawaban ragu-ragu tidak valid.'
        USING ERRCODE = '22023';
    END IF;
    v_is_doubtful := COALESCE((v_answer ->> 'isDoubtful')::BOOLEAN, FALSE);

    IF v_question_type = 'mcq' THEN
      IF COALESCE(v_answer_data ->> 'selected_option_id', '') !~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
         OR v_answer_data ? 'text' THEN
        RAISE EXCEPTION 'Format jawaban pilihan ganda tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_selected_option_id := (v_answer_data ->> 'selected_option_id')::UUID;

      SELECT opt.is_correct
      INTO v_is_correct
      FROM public.exam_option_orders AS oo
      JOIN public.question_options AS opt
        ON opt.id = oo.option_id
       AND opt.question_id = oo.question_id
      WHERE oo.session_id = v_session.id
        AND oo.question_id = v_question_id
        AND oo.option_id = v_selected_option_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilihan jawaban tidak termasuk opsi yang diberikan pada sesi ini.'
          USING ERRCODE = '22023';
      END IF;

      v_awarded_points := CASE
        WHEN v_is_correct IS TRUE THEN v_awarded_points
        ELSE 0
      END;
      v_mcq_score := v_mcq_score + v_awarded_points;
    ELSIF v_question_type = 'essay' THEN
      IF NOT (v_answer_data ? 'text')
         OR jsonb_typeof(v_answer_data -> 'text') <> 'string'
         OR LENGTH(v_answer_data ->> 'text') > 20000
         OR v_answer_data ? 'selected_option_id' THEN
        RAISE EXCEPTION 'Format jawaban esai tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_is_correct := NULL;
      v_awarded_points := NULL;
    ELSE
      RAISE EXCEPTION 'Jenis soal sesi tidak dikenali.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.exam_answers (
      session_id,
      question_id,
      answer_data,
      is_doubtful,
      is_correct,
      awarded_points,
      submitted_at
    )
    VALUES (
      v_session.id,
      v_question_id,
      v_answer_data,
      v_is_doubtful,
      v_is_correct,
      v_awarded_points,
      v_now
    )
    ON CONFLICT (session_id, question_id) DO UPDATE
    SET
      answer_data = EXCLUDED.answer_data,
      is_doubtful = EXCLUDED.is_doubtful,
      is_correct = EXCLUDED.is_correct,
      awarded_points = EXCLUDED.awarded_points,
      submitted_at = EXCLUDED.submitted_at,
      updated_at = v_now;
  END LOOP;

  SELECT COUNT(*)::INTEGER
  INTO v_pending_essay_count
  FROM public.exam_answers AS answer
  JOIN public.questions AS question ON question.id = answer.question_id
  WHERE answer.session_id = v_session.id
    AND question.question_type::TEXT = 'essay'
    AND answer.graded_at IS NULL;

  -- Unanswered essay questions have no answer row and do not require grading.
  v_essay_graded := (v_pending_essay_count = 0);
  v_final_status := CASE
    WHEN p_submit_type = 'auto' OR v_now >= v_session.deadline_at
      THEN 'auto_submitted'::public.session_status
    ELSE 'submitted'::public.session_status
  END;

  INSERT INTO public.exam_results (
    session_id,
    mcq_score,
    essay_score,
    total_score,
    max_score,
    essay_graded,
    finalized_at
  )
  VALUES (
    v_session.id,
    v_mcq_score,
    v_essay_score,
    v_mcq_score + v_essay_score,
    v_max_score,
    v_essay_graded,
    CASE WHEN v_essay_graded THEN v_now ELSE NULL END
  )
  ON CONFLICT (session_id) DO UPDATE
  SET
    mcq_score = EXCLUDED.mcq_score,
    essay_score = EXCLUDED.essay_score,
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    essay_graded = EXCLUDED.essay_graded,
    finalized_at = EXCLUDED.finalized_at,
    updated_at = v_now;

  UPDATE public.exam_sessions
  SET
    status = v_final_status,
    submitted_at = v_now,
    last_heartbeat_at = v_now
  WHERE id = v_session.id;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details
  )
  VALUES (
    p_actor_profile_id,
    CASE WHEN v_final_status = 'auto_submitted'::public.session_status
      THEN 'auto_submit_exam'
      ELSE 'submit_exam'
    END,
    'exam_sessions',
    v_session.id::TEXT,
    jsonb_build_object(
      'exam_id', v_session.exam_id,
      'student_id', v_session.student_id,
      'answer_count', jsonb_array_length(p_answers),
      'question_count', v_question_count,
      'mcq_score', v_mcq_score,
      'max_score', v_max_score,
      'status', v_final_status::TEXT
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_final_status::TEXT,
    'mcqScore', v_mcq_score,
    'essayScore', v_essay_score,
    'totalScore', v_mcq_score + v_essay_score,
    'maxScore', v_max_score,
    'essayGraded', v_essay_graded,
    'questionCount', v_question_count,
    'alreadySubmitted', false
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
TO service_role;

COMMENT ON FUNCTION public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT) IS
'Validates participant ownership and session question/option membership, scores MCQ answers server-side, saves answers/results, and finalizes the session atomically. Service role only.';

-- ============================================================
-- END 085
-- ============================================================
 THEN
      RAISE EXCEPTION 'Format salah satu jawaban tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    v_question_id := (v_answer ->> 'questionId')::UUID;
    v_answer_data := v_answer -> 'answerData';

    IF COALESCE(jsonb_typeof(v_answer_data), '') <> 'object' THEN
      RAISE EXCEPTION 'Data jawaban harus berupa objek JSON.'
        USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_object_keys(v_answer_data) AS keys(key_name)
      WHERE keys.key_name NOT IN ('selected_option_id', 'text')
    ) THEN
      RAISE EXCEPTION 'Data jawaban mengandung properti yang tidak diizinkan.'
        USING ERRCODE = '22023';
    END IF;

    SELECT q.question_type::TEXT, q.points
    INTO v_question_type, v_awarded_points
    FROM public.exam_question_orders AS qo
    JOIN public.questions AS q ON q.id = qo.question_id
    WHERE qo.session_id = v_session.id
      AND qo.question_id = v_question_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Jawaban berisi soal yang bukan bagian dari sesi ujian.'
        USING ERRCODE = '22023';
    END IF;

    IF v_answer ? 'isDoubtful'
       AND jsonb_typeof(v_answer -> 'isDoubtful') <> 'boolean' THEN
      RAISE EXCEPTION 'Penanda jawaban ragu-ragu tidak valid.'
        USING ERRCODE = '22023';
    END IF;
    v_is_doubtful := COALESCE((v_answer ->> 'isDoubtful')::BOOLEAN, FALSE);

    IF v_question_type = 'mcq' THEN
      IF COALESCE(v_answer_data ->> 'selected_option_id', '') !~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
         OR v_answer_data ? 'text' THEN
        RAISE EXCEPTION 'Format jawaban pilihan ganda tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_selected_option_id := (v_answer_data ->> 'selected_option_id')::UUID;

      SELECT opt.is_correct
      INTO v_is_correct
      FROM public.exam_option_orders AS oo
      JOIN public.question_options AS opt
        ON opt.id = oo.option_id
       AND opt.question_id = oo.question_id
      WHERE oo.session_id = v_session.id
        AND oo.question_id = v_question_id
        AND oo.option_id = v_selected_option_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilihan jawaban tidak termasuk opsi yang diberikan pada sesi ini.'
          USING ERRCODE = '22023';
      END IF;

      v_awarded_points := CASE
        WHEN v_is_correct IS TRUE THEN v_awarded_points
        ELSE 0
      END;
      v_mcq_score := v_mcq_score + v_awarded_points;
    ELSIF v_question_type = 'essay' THEN
      IF NOT (v_answer_data ? 'text')
         OR jsonb_typeof(v_answer_data -> 'text') <> 'string'
         OR LENGTH(v_answer_data ->> 'text') > 20000
         OR v_answer_data ? 'selected_option_id' THEN
        RAISE EXCEPTION 'Format jawaban esai tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_is_correct := NULL;
      v_awarded_points := NULL;
    ELSE
      RAISE EXCEPTION 'Jenis soal sesi tidak dikenali.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.exam_answers (
      session_id,
      question_id,
      answer_data,
      is_doubtful,
      is_correct,
      awarded_points,
      submitted_at
    )
    VALUES (
      v_session.id,
      v_question_id,
      v_answer_data,
      v_is_doubtful,
      v_is_correct,
      v_awarded_points,
      v_now
    )
    ON CONFLICT (session_id, question_id) DO UPDATE
    SET
      answer_data = EXCLUDED.answer_data,
      is_doubtful = EXCLUDED.is_doubtful,
      is_correct = EXCLUDED.is_correct,
      awarded_points = EXCLUDED.awarded_points,
      submitted_at = EXCLUDED.submitted_at,
      updated_at = v_now;
  END LOOP;

  SELECT COUNT(*)::INTEGER
  INTO v_pending_essay_count
  FROM public.exam_answers AS answer
  JOIN public.questions AS question ON question.id = answer.question_id
  WHERE answer.session_id = v_session.id
    AND question.question_type::TEXT = 'essay'
    AND answer.graded_at IS NULL;

  -- Unanswered essay questions have no answer row and do not require grading.
  v_essay_graded := (v_pending_essay_count = 0);
  v_final_status := CASE
    WHEN p_submit_type = 'auto' OR v_now >= v_session.deadline_at
      THEN 'auto_submitted'::public.session_status
    ELSE 'submitted'::public.session_status
  END;

  INSERT INTO public.exam_results (
    session_id,
    mcq_score,
    essay_score,
    total_score,
    max_score,
    essay_graded,
    finalized_at
  )
  VALUES (
    v_session.id,
    v_mcq_score,
    v_essay_score,
    v_mcq_score + v_essay_score,
    v_max_score,
    v_essay_graded,
    CASE WHEN v_essay_graded THEN v_now ELSE NULL END
  )
  ON CONFLICT (session_id) DO UPDATE
  SET
    mcq_score = EXCLUDED.mcq_score,
    essay_score = EXCLUDED.essay_score,
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    essay_graded = EXCLUDED.essay_graded,
    finalized_at = EXCLUDED.finalized_at,
    updated_at = v_now;

  UPDATE public.exam_sessions
  SET
    status = v_final_status,
    submitted_at = v_now,
    last_heartbeat_at = v_now
  WHERE id = v_session.id;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details
  )
  VALUES (
    p_actor_profile_id,
    CASE WHEN v_final_status = 'auto_submitted'::public.session_status
      THEN 'auto_submit_exam'
      ELSE 'submit_exam'
    END,
    'exam_sessions',
    v_session.id::TEXT,
    jsonb_build_object(
      'exam_id', v_session.exam_id,
      'student_id', v_session.student_id,
      'answer_count', jsonb_array_length(p_answers),
      'question_count', v_question_count,
      'mcq_score', v_mcq_score,
      'max_score', v_max_score,
      'status', v_final_status::TEXT
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_final_status::TEXT,
    'mcqScore', v_mcq_score,
    'essayScore', v_essay_score,
    'totalScore', v_mcq_score + v_essay_score,
    'maxScore', v_max_score,
    'essayGraded', v_essay_graded,
    'questionCount', v_question_count,
    'alreadySubmitted', false
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
TO service_role;

COMMENT ON FUNCTION public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT) IS
'Validates participant ownership and session question/option membership, scores MCQ answers server-side, saves answers/results, and finalizes the session atomically. Service role only.';

-- ============================================================
-- END 085
-- ============================================================
 THEN
      RAISE EXCEPTION 'Format salah satu jawaban tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    v_question_id := (v_answer ->> 'questionId')::UUID;
    v_answer_data := v_answer -> 'answerData';

    IF COALESCE(jsonb_typeof(v_answer_data), '') <> 'object' THEN
      RAISE EXCEPTION 'Data jawaban harus berupa objek JSON.'
        USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_object_keys(v_answer_data) AS keys(key_name)
      WHERE keys.key_name NOT IN ('selected_option_id', 'text')
    ) THEN
      RAISE EXCEPTION 'Data jawaban mengandung properti yang tidak diizinkan.'
        USING ERRCODE = '22023';
    END IF;

    SELECT q.question_type::TEXT, q.points
    INTO v_question_type, v_awarded_points
    FROM public.exam_question_orders AS qo
    JOIN public.questions AS q ON q.id = qo.question_id
    WHERE qo.session_id = v_session.id
      AND qo.question_id = v_question_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Jawaban berisi soal yang bukan bagian dari sesi ujian.'
        USING ERRCODE = '22023';
    END IF;

    IF v_answer ? 'isDoubtful'
       AND jsonb_typeof(v_answer -> 'isDoubtful') <> 'boolean' THEN
      RAISE EXCEPTION 'Penanda jawaban ragu-ragu tidak valid.'
        USING ERRCODE = '22023';
    END IF;
    v_is_doubtful := COALESCE((v_answer ->> 'isDoubtful')::BOOLEAN, FALSE);

    IF v_question_type = 'mcq' THEN
      IF COALESCE(v_answer_data ->> 'selected_option_id', '') !~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
         OR v_answer_data ? 'text' THEN
        RAISE EXCEPTION 'Format jawaban pilihan ganda tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_selected_option_id := (v_answer_data ->> 'selected_option_id')::UUID;

      SELECT opt.is_correct
      INTO v_is_correct
      FROM public.exam_option_orders AS oo
      JOIN public.question_options AS opt
        ON opt.id = oo.option_id
       AND opt.question_id = oo.question_id
      WHERE oo.session_id = v_session.id
        AND oo.question_id = v_question_id
        AND oo.option_id = v_selected_option_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilihan jawaban tidak termasuk opsi yang diberikan pada sesi ini.'
          USING ERRCODE = '22023';
      END IF;

      v_awarded_points := CASE
        WHEN v_is_correct IS TRUE THEN v_awarded_points
        ELSE 0
      END;
      v_mcq_score := v_mcq_score + v_awarded_points;
    ELSIF v_question_type = 'essay' THEN
      IF NOT (v_answer_data ? 'text')
         OR jsonb_typeof(v_answer_data -> 'text') <> 'string'
         OR LENGTH(v_answer_data ->> 'text') > 20000
         OR v_answer_data ? 'selected_option_id' THEN
        RAISE EXCEPTION 'Format jawaban esai tidak valid.'
          USING ERRCODE = '22023';
      END IF;

      v_is_correct := NULL;
      v_awarded_points := NULL;
    ELSE
      RAISE EXCEPTION 'Jenis soal sesi tidak dikenali.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.exam_answers (
      session_id,
      question_id,
      answer_data,
      is_doubtful,
      is_correct,
      awarded_points,
      submitted_at
    )
    VALUES (
      v_session.id,
      v_question_id,
      v_answer_data,
      v_is_doubtful,
      v_is_correct,
      v_awarded_points,
      v_now
    )
    ON CONFLICT (session_id, question_id) DO UPDATE
    SET
      answer_data = EXCLUDED.answer_data,
      is_doubtful = EXCLUDED.is_doubtful,
      is_correct = EXCLUDED.is_correct,
      awarded_points = EXCLUDED.awarded_points,
      submitted_at = EXCLUDED.submitted_at,
      updated_at = v_now;
  END LOOP;

  SELECT COUNT(*)::INTEGER
  INTO v_pending_essay_count
  FROM public.exam_answers AS answer
  JOIN public.questions AS question ON question.id = answer.question_id
  WHERE answer.session_id = v_session.id
    AND question.question_type::TEXT = 'essay'
    AND answer.graded_at IS NULL;

  -- Unanswered essay questions have no answer row and do not require grading.
  v_essay_graded := (v_pending_essay_count = 0);
  v_final_status := CASE
    WHEN p_submit_type = 'auto' OR v_now >= v_session.deadline_at
      THEN 'auto_submitted'::public.session_status
    ELSE 'submitted'::public.session_status
  END;

  INSERT INTO public.exam_results (
    session_id,
    mcq_score,
    essay_score,
    total_score,
    max_score,
    essay_graded,
    finalized_at
  )
  VALUES (
    v_session.id,
    v_mcq_score,
    v_essay_score,
    v_mcq_score + v_essay_score,
    v_max_score,
    v_essay_graded,
    CASE WHEN v_essay_graded THEN v_now ELSE NULL END
  )
  ON CONFLICT (session_id) DO UPDATE
  SET
    mcq_score = EXCLUDED.mcq_score,
    essay_score = EXCLUDED.essay_score,
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    essay_graded = EXCLUDED.essay_graded,
    finalized_at = EXCLUDED.finalized_at,
    updated_at = v_now;

  UPDATE public.exam_sessions
  SET
    status = v_final_status,
    submitted_at = v_now,
    last_heartbeat_at = v_now
  WHERE id = v_session.id;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details
  )
  VALUES (
    p_actor_profile_id,
    CASE WHEN v_final_status = 'auto_submitted'::public.session_status
      THEN 'auto_submit_exam'
      ELSE 'submit_exam'
    END,
    'exam_sessions',
    v_session.id::TEXT,
    jsonb_build_object(
      'exam_id', v_session.exam_id,
      'student_id', v_session.student_id,
      'answer_count', jsonb_array_length(p_answers),
      'question_count', v_question_count,
      'mcq_score', v_mcq_score,
      'max_score', v_max_score,
      'status', v_final_status::TEXT
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_final_status::TEXT,
    'mcqScore', v_mcq_score,
    'essayScore', v_essay_score,
    'totalScore', v_mcq_score + v_essay_score,
    'maxScore', v_max_score,
    'essayGraded', v_essay_graded,
    'questionCount', v_question_count,
    'alreadySubmitted', false
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT)
TO service_role;

COMMENT ON FUNCTION public.submit_exam_answers_atomic(UUID, UUID, JSONB, TEXT) IS
'Validates participant ownership and session question/option membership, scores MCQ answers server-side, saves answers/results, and finalizes the session atomically. Service role only.';

-- ============================================================
-- END 085
-- ============================================================
