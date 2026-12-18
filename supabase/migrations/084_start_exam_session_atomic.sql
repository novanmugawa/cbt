-- ============================================================
-- 084_START_EXAM_SESSION_ATOMIC
-- Creates/resumes an exam session and its randomized question
-- and option orders in one transaction.
-- Intended caller: exam-start Edge Function with service_role.
-- ============================================================

CREATE OR REPLACE FUNCTION public.start_exam_session(
  p_exam_id UUID,
  p_student_id UUID,
  p_actor_profile_id UUID,
  p_client_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_student public.students%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_session public.exam_sessions%ROWTYPE;
  v_assignment public.exam_assignments%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_deadline TIMESTAMPTZ;
  v_mcq_count INTEGER;
  v_essay_count INTEGER;
  v_invalid_mcq_count INTEGER;
  v_question_count INTEGER;
BEGIN
  IF p_exam_id IS NULL
     OR p_student_id IS NULL
     OR p_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'Parameter mulai ujian tidak lengkap.'
      USING ERRCODE = '22023';
  END IF;

  IF p_client_metadata IS NOT NULL
     AND jsonb_typeof(p_client_metadata) <> 'object' THEN
    RAISE EXCEPTION 'Metadata perangkat harus berupa objek JSON.'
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

  -- Serialize starts for the same student to protect the unique
  -- (exam_id, student_id) session constraint from concurrent requests.
  SELECT *
  INTO v_student
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_student.profile_id IS DISTINCT FROM p_actor_profile_id
     OR v_student.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Data peserta tidak ditemukan atau tidak cocok.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = p_exam_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ujian tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_exam.status::TEXT NOT IN ('published', 'active') THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Ujian belum dipublikasikan atau sudah ditutup.'
    );
  END IF;

  IF v_exam.duration_minutes IS NULL
     OR v_exam.duration_minutes < 1
     OR v_exam.duration_minutes > 600 THEN
    RAISE EXCEPTION 'Durasi ujian tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_assignment
  FROM public.exam_assignments
  WHERE exam_id = p_exam_id
    AND student_id = p_student_id
    AND is_eligible IS TRUE
  FOR SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Peserta tidak terdaftar atau tidak memenuhi syarat ujian.'
    );
  END IF;

  -- A session is unique per exam and student. Existing active sessions
  -- are resumed; terminal or locked sessions cannot be restarted.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE exam_id = p_exam_id
    AND student_id = p_student_id
  FOR UPDATE;

  -- Capture authoritative database time only after all relevant row locks
  -- are acquired, so lock contention cannot make schedule/deadline checks stale.
  v_now := clock_timestamp();

  IF v_exam.starts_at IS NOT NULL AND v_now < v_exam.starts_at THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Ujian belum memasuki waktu mulai.'
    );
  END IF;

  IF FOUND THEN
    IF v_session.status::TEXT <> 'started' THEN
      RETURN jsonb_build_object(
        'success', false,
        'message', 'Sesi ujian sudah berstatus terminal atau dikunci.',
        'status', v_session.status::TEXT,
        'session_id', v_session.id
      );
    END IF;

    SELECT
      COUNT(*)::INTEGER,
      COUNT(*) FILTER (WHERE q.question_type::TEXT = 'mcq')::INTEGER,
      COUNT(*) FILTER (WHERE q.question_type::TEXT = 'essay')::INTEGER
    INTO v_question_count, v_mcq_count, v_essay_count
    FROM public.exam_question_orders AS qo
    JOIN public.questions AS q ON q.id = qo.question_id
    WHERE qo.session_id = v_session.id;

    IF v_question_count = 0
       OR v_mcq_count <> COALESCE(v_exam.max_mcq_questions, 0)
       OR v_essay_count <> COALESCE(v_exam.max_essay_questions, 0) THEN
      RAISE EXCEPTION 'Komposisi urutan soal sesi lama tidak lengkap atau tidak sesuai konfigurasi ujian. Perlu pemeriksaan administrator.'
        USING ERRCODE = '55000';
    END IF;

    IF EXISTS (
      SELECT qo.question_id
      FROM public.exam_question_orders AS qo
      JOIN public.questions AS q ON q.id = qo.question_id
      LEFT JOIN public.exam_option_orders AS oo
        ON oo.session_id = qo.session_id
       AND oo.question_id = qo.question_id
      WHERE qo.session_id = v_session.id
        AND q.question_type::TEXT = 'mcq'
      GROUP BY qo.question_id
      HAVING COUNT(oo.option_id) <> 5
    ) THEN
      RAISE EXCEPTION 'Urutan opsi sesi lama tidak lengkap. Perlu pemeriksaan administrator.'
        USING ERRCODE = '55000';
    END IF;

    UPDATE public.exam_sessions
    SET
      client_metadata = COALESCE(p_client_metadata, '{}'::JSONB),
      last_heartbeat_at = v_now
    WHERE id = v_session.id
    RETURNING * INTO v_session;

    INSERT INTO public.session_heartbeats (
      session_id, last_seen_at, connection_state, client_metadata
    )
    VALUES (
      v_session.id,
      v_now,
      CASE
        WHEN jsonb_typeof(p_client_metadata -> 'online') = 'boolean'
         AND p_client_metadata ->> 'online' = 'false'
          THEN 'offline'
        ELSE 'online'
      END,
      COALESCE(p_client_metadata, '{}'::JSONB)
    )
    ON CONFLICT (session_id) DO UPDATE
    SET
      last_seen_at = EXCLUDED.last_seen_at,
      connection_state = EXCLUDED.connection_state,
      client_metadata = EXCLUDED.client_metadata;

    RETURN jsonb_build_object(
      'success', true,
      'session_id', v_session.id,
      'resumed', true,
      'already_started', true
    );
  END IF;

  -- A running session may be resumed after the exam schedule/deadline.
  -- Its original deadline remains authoritative and the client will
  -- immediately submit cached local answers as an automatic submission.
  -- The schedule end is enforced only when creating a NEW session.
  IF v_exam.ends_at IS NOT NULL AND v_now >= v_exam.ends_at THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Waktu pelaksanaan ujian telah berakhir.'
    );
  END IF;

  IF COALESCE(v_exam.max_mcq_questions, 0)
     + COALESCE(v_exam.max_essay_questions, 0) < 1 THEN
    RAISE EXCEPTION 'Konfigurasi jumlah soal ujian kosong.'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE question_type::TEXT = 'mcq'),
    COUNT(*) FILTER (WHERE question_type::TEXT = 'essay')
  INTO v_mcq_count, v_essay_count
  FROM public.questions
  WHERE subject_id = v_exam.subject_id
    AND is_active IS TRUE;

  IF v_mcq_count < v_exam.max_mcq_questions
     OR v_essay_count < v_exam.max_essay_questions THEN
    RAISE EXCEPTION
      'Bank soal belum mencukupi. Dibutuhkan % pilihan ganda dan % esai; tersedia % dan %.',
      v_exam.max_mcq_questions,
      v_exam.max_essay_questions,
      v_mcq_count,
      v_essay_count
      USING ERRCODE = '22023';
  END IF;

  v_deadline := CASE
    WHEN v_exam.ends_at IS NULL
      THEN v_now + make_interval(mins => v_exam.duration_minutes)
    ELSE LEAST(
      v_now + make_interval(mins => v_exam.duration_minutes),
      v_exam.ends_at
    )
  END;

  IF v_deadline <= v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Tidak tersedia waktu tersisa untuk memulai ujian.'
    );
  END IF;

  INSERT INTO public.exam_sessions (
    exam_id,
    student_id,
    status,
    started_at,
    deadline_at,
    last_heartbeat_at,
    client_metadata
  )
  VALUES (
    p_exam_id,
    p_student_id,
    'started'::public.session_status,
    v_now,
    v_deadline,
    v_now,
    COALESCE(p_client_metadata, '{}'::JSONB)
  )
  RETURNING * INTO v_session;

  -- Select the configured number of active questions by type.
  -- Random ordering is generated once and persisted for this session.
  WITH ranked_questions AS (
    SELECT
      q.id,
      q.question_type,
      q.created_at,
      ROW_NUMBER() OVER (
        PARTITION BY q.question_type
        ORDER BY
          CASE WHEN v_exam.shuffle_questions THEN random() END,
          CASE WHEN NOT v_exam.shuffle_questions THEN q.created_at END,
          q.id
      ) AS type_rank
    FROM public.questions AS q
    WHERE q.subject_id = v_exam.subject_id
      AND q.is_active IS TRUE
      AND q.question_type::TEXT IN ('mcq', 'essay')
  ),
  selected_questions AS (
    SELECT id, question_type, type_rank
    FROM ranked_questions
    WHERE
      (question_type::TEXT = 'mcq' AND type_rank <= v_exam.max_mcq_questions)
      OR
      (question_type::TEXT = 'essay' AND type_rank <= v_exam.max_essay_questions)
  ),
  ordered_questions AS (
    SELECT
      id,
      ROW_NUMBER() OVER (
        ORDER BY
          CASE WHEN v_exam.shuffle_questions THEN random() END,
          CASE WHEN NOT v_exam.shuffle_questions THEN question_type::TEXT END,
          type_rank,
          id
      )::INTEGER AS question_position
    FROM selected_questions
  )
  INSERT INTO public.exam_question_orders (
    session_id, question_id, question_position
  )
  SELECT v_session.id, id, question_position
  FROM ordered_questions;

  SELECT COUNT(*)
  INTO v_question_count
  FROM public.exam_question_orders
  WHERE session_id = v_session.id;

  IF v_question_count <>
     (v_exam.max_mcq_questions + v_exam.max_essay_questions) THEN
    RAISE EXCEPTION 'Jumlah soal yang berhasil dipilih tidak sesuai konfigurasi ujian.'
      USING ERRCODE = '55000';
  END IF;

  -- Each selected MCQ must have exactly five options and one correct key.
  SELECT COUNT(*)
  INTO v_invalid_mcq_count
  FROM public.exam_question_orders AS qo
  JOIN public.questions AS q ON q.id = qo.question_id
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) AS option_count,
      COUNT(*) FILTER (WHERE is_correct IS TRUE) AS correct_count
    FROM public.question_options AS opt
    WHERE opt.question_id = q.id
  ) AS option_stats ON TRUE
  WHERE qo.session_id = v_session.id
    AND q.question_type::TEXT = 'mcq'
    AND (
      option_stats.option_count <> 5
      OR option_stats.correct_count <> 1
    );

  IF v_invalid_mcq_count > 0 THEN
    RAISE EXCEPTION 'Soal pilihan ganda terpilih harus memiliki lima opsi dan tepat satu kunci jawaban.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.exam_option_orders (
    session_id, question_id, option_id, option_position
  )
  SELECT
    v_session.id,
    q.id,
    opt.id,
    ROW_NUMBER() OVER (
      PARTITION BY q.id
      ORDER BY
        CASE WHEN v_exam.shuffle_options THEN random() END,
        CASE WHEN NOT v_exam.shuffle_options THEN opt.sort_order::DOUBLE PRECISION END,
        opt.id
    )::INTEGER
  FROM public.exam_question_orders AS qord
  JOIN public.questions AS q ON q.id = qord.question_id
  JOIN public.question_options AS opt ON opt.question_id = q.id
  WHERE qord.session_id = v_session.id
    AND q.question_type::TEXT = 'mcq';

  INSERT INTO public.session_heartbeats (
    session_id, last_seen_at, connection_state, client_metadata
  )
  VALUES (
    v_session.id,
    v_now,
    CASE
      WHEN jsonb_typeof(p_client_metadata -> 'online') = 'boolean'
       AND p_client_metadata ->> 'online' = 'false'
        THEN 'offline'
      ELSE 'online'
    END,
    COALESCE(p_client_metadata, '{}'::JSONB)
  )
  ON CONFLICT (session_id) DO UPDATE
  SET
    last_seen_at = EXCLUDED.last_seen_at,
    connection_state = EXCLUDED.connection_state,
    client_metadata = EXCLUDED.client_metadata;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_table, entity_id, details
  )
  VALUES (
    p_actor_profile_id,
    'start_exam_session',
    'exam_sessions',
    v_session.id::TEXT,
    jsonb_build_object(
      'exam_id', p_exam_id,
      'student_id', p_student_id,
      'deadline_at', v_deadline,
      'question_count', v_question_count
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_session.id,
    'resumed', false,
    'already_started', false
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.start_exam_session(UUID, UUID, UUID, JSONB)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.start_exam_session(UUID, UUID, UUID, JSONB)
TO service_role;

COMMENT ON FUNCTION public.start_exam_session(UUID, UUID, UUID, JSONB) IS
'Atomically validates eligibility, creates/resumes an exam session, persists randomized question and option orders, and initializes heartbeat. Service role only.';

-- ============================================================
-- END 084
-- ============================================================
