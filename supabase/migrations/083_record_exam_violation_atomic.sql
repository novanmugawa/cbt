-- ============================================================
-- 083_RECORD_EXAM_VIOLATION_ATOMIC
-- Atomically records a participant violation and applies policy.
-- Intended caller: exam-violation Edge Function with service_role.
-- ============================================================

CREATE OR REPLACE FUNCTION public.record_exam_violation(
  p_session_id UUID,
  p_actor_profile_id UUID,
  p_violation_type public.violation_type,
  p_details JSONB DEFAULT '{}'::JSONB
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
  v_exam public.exams%ROWTYPE;
  v_occurrence SMALLINT;
  v_action public.violation_action;
  v_new_status public.session_status;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_details JSONB;
  v_message TEXT;
BEGIN
  IF p_session_id IS NULL
     OR p_actor_profile_id IS NULL
     OR p_violation_type IS NULL THEN
    RAISE EXCEPTION 'Parameter pelanggaran tidak lengkap.'
      USING ERRCODE = '22023';
  END IF;

  IF p_details IS NOT NULL
     AND jsonb_typeof(p_details) <> 'object' THEN
    RAISE EXCEPTION 'Detail pelanggaran harus berupa objek JSON.'
      USING ERRCODE = '22023';
  END IF;

  v_details := COALESCE(p_details, '{}'::JSONB);

  SELECT *
  INTO v_actor
  FROM public.profiles
  WHERE id = p_actor_profile_id
  FOR SHARE;

  IF NOT FOUND
     OR v_actor.role::TEXT <> 'student'
     OR v_actor.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Peserta tidak aktif atau tidak berwenang.'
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

  IF v_session.status::TEXT <> 'started' THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Sesi ujian tidak sedang berlangsung.',
      'status', v_session.status::TEXT,
      'violation_count', v_session.violation_count
    );
  END IF;

  SELECT *
  INTO v_student
  FROM public.students
  WHERE id = v_session.student_id
  FOR SHARE;

  IF NOT FOUND
     OR v_student.profile_id IS DISTINCT FROM p_actor_profile_id
     OR v_student.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Peserta tidak memiliki sesi ini.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = v_session.exam_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data ujian tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  v_occurrence := (COALESCE(v_session.violation_count, 0) + 1)::SMALLINT;

  IF v_occurrence < v_exam.max_violations
     OR v_exam.violation_policy = 'warn' THEN
    v_action := 'warning'::public.violation_action;
    v_new_status := 'started'::public.session_status;
    v_message := 'Pelanggaran tercatat. Harap tetap berada pada halaman ujian.';
  ELSIF v_exam.violation_policy = 'terminate' THEN
    v_action := 'terminated'::public.violation_action;
    v_new_status := 'cancelled'::public.session_status;
    v_message := 'Sesi dihentikan karena batas pelanggaran tercapai.';
  ELSE
    v_action := 'locked'::public.violation_action;
    v_new_status := 'locked'::public.session_status;
    v_message := 'Sesi dikunci karena batas pelanggaran tercapai. Hubungi proktor.';
  END IF;

  INSERT INTO public.exam_violations (
    session_id,
    violation_type,
    details,
    occurrence_number,
    action_taken,
    occurred_at,
    recorded_by
  )
  VALUES (
    v_session.id,
    p_violation_type,
    v_details,
    v_occurrence,
    v_action,
    v_now,
    p_actor_profile_id
  );

  UPDATE public.exam_sessions
  SET
    violation_count = v_occurrence,
    status = v_new_status,
    locked_at = CASE
      WHEN v_action IN (
        'locked'::public.violation_action,
        'terminated'::public.violation_action
      ) THEN v_now
      ELSE locked_at
    END,
    lock_reason = CASE
      WHEN v_action = 'locked'::public.violation_action
        THEN 'Batas pelanggaran tercapai; menunggu pemeriksaan proktor.'
      WHEN v_action = 'terminated'::public.violation_action
        THEN 'Sesi dihentikan karena kebijakan pelanggaran ujian.'
      ELSE lock_reason
    END
  WHERE id = v_session.id
  RETURNING status INTO v_new_status;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details
  )
  VALUES (
    p_actor_profile_id,
    'record_exam_violation',
    'exam_sessions',
    v_session.id::TEXT,
    jsonb_build_object(
      'exam_id', v_session.exam_id,
      'student_id', v_session.student_id,
      'violation_type', p_violation_type::TEXT,
      'occurrence_number', v_occurrence,
      'action_taken', v_action::TEXT,
      'session_status', v_new_status::TEXT
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', v_message,
    'session_id', v_session.id,
    'violation_count', v_occurrence,
    'occurrence_number', v_occurrence,
    'max_violations', v_exam.max_violations,
    'action_taken', v_action::TEXT,
    'status', v_new_status::TEXT
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.record_exam_violation(UUID, UUID, public.violation_type, JSONB)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.record_exam_violation(UUID, UUID, public.violation_type, JSONB)
TO service_role;

COMMENT ON FUNCTION public.record_exam_violation(
  UUID, UUID, public.violation_type, JSONB
) IS
'Atomically records a participant violation, increments the session counter, applies the exam policy, and writes an audit log. Service role only.';

-- ============================================================
-- END 083
-- ============================================================
