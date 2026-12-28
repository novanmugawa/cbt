-- CBT ASTS: proctor recovery for sessions locked by violation policy.
-- Keeps answers, question order, started_at and deadline_at unchanged.
CREATE OR REPLACE FUNCTION public.proctor_reopen_exam_session(
  p_session_id UUID,
  p_actor_profile_id UUID,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF p_session_id IS NULL OR p_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'Parameter pemulihan sesi tidak lengkap.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Sesi tidak ditemukan.');
  END IF;

  IF v_session.status::TEXT <> 'locked' THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Hanya sesi berstatus terkunci yang dapat dipulihkan.',
      'status', v_session.status::TEXT
    );
  END IF;

  IF v_session.deadline_at IS NULL OR v_session.deadline_at <= v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Waktu ujian telah habis. Sesi tidak dapat dibuka kembali.'
    );
  END IF;

  UPDATE public.exam_sessions
  SET
    status = 'started'::public.session_status,
    violation_count = 0,
    locked_at = NULL,
    lock_reason = NULL
  WHERE id = p_session_id;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_table, entity_id, details
  ) VALUES (
    p_actor_profile_id,
    'proctor_reopen_exam_session',
    'exam_sessions',
    p_session_id::TEXT,
    jsonb_build_object(
      'previous_status', 'locked',
      'new_status', 'started',
      'previous_violation_count', v_session.violation_count,
      'new_violation_count', 0,
      'deadline_at_preserved', v_session.deadline_at,
      'note', LEFT(COALESCE(p_note, ''), 500)
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Sesi berhasil dibuka kembali. Jawaban dan sisa waktu tetap dipertahankan.',
    'session_id', p_session_id,
    'status', 'started',
    'violation_count', 0,
    'deadline_at', v_session.deadline_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.proctor_reopen_exam_session(UUID, UUID, TEXT)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proctor_reopen_exam_session(UUID, UUID, TEXT)
TO service_role;
