-- CBT ASTS: audited recovery for locked sessions, including expired deadlines.
-- Keeps answers, question order, started_at, and violation history intact.
CREATE OR REPLACE FUNCTION public.proctor_reopen_exam_session(
  p_session_id UUID,
  p_actor_profile_id UUID,
  p_note TEXT DEFAULT NULL,
  p_extension_minutes INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_new_deadline TIMESTAMPTZ;
  v_expired BOOLEAN;
BEGIN
  IF p_session_id IS NULL OR p_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'Parameter pemulihan sesi tidak lengkap.'
      USING ERRCODE = '22023';
  END IF;

  IF p_extension_minutes IS NULL OR p_extension_minutes < 0 OR p_extension_minutes > 120 THEN
    RAISE EXCEPTION 'Waktu tambahan harus 0 sampai 120 menit.'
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

  v_expired := v_session.deadline_at IS NULL OR v_session.deadline_at <= v_now;

  IF v_expired AND p_extension_minutes < 1 THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Waktu ujian telah habis. Tentukan waktu tambahan 1 sampai 120 menit untuk memulihkan sesi.'
    );
  END IF;

  IF p_extension_minutes > 0 THEN
    v_new_deadline := CASE
      WHEN v_expired THEN v_now + make_interval(mins => p_extension_minutes)
      ELSE v_session.deadline_at + make_interval(mins => p_extension_minutes)
    END;
  ELSE
    v_new_deadline := v_session.deadline_at;
  END IF;

  UPDATE public.exam_sessions
  SET
    status = 'started'::public.session_status,
    deadline_at = v_new_deadline,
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
      'violation_count_preserved', v_session.violation_count,
      'previous_deadline_at', v_session.deadline_at,
      'new_deadline_at', v_new_deadline,
      'extension_minutes', p_extension_minutes,
      'was_deadline_expired', v_expired,
      'locked_at', v_session.locked_at,
      'lock_reason', v_session.lock_reason,
      'note', LEFT(COALESCE(p_note, ''), 500)
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', CASE
      WHEN v_expired THEN 'Sesi berhasil dipulihkan dengan waktu tambahan. Riwayat pelanggaran dan jawaban tetap dipertahankan.'
      WHEN p_extension_minutes > 0 THEN 'Sesi berhasil dipulihkan dan batas waktu diperpanjang. Riwayat pelanggaran dan jawaban tetap dipertahankan.'
      ELSE 'Sesi berhasil dibuka kembali. Riwayat pelanggaran, jawaban, dan batas waktu tetap dipertahankan.'
    END,
    'session_id', p_session_id,
    'status', 'started',
    'violation_count', v_session.violation_count,
    'deadline_at', v_new_deadline,
    'extension_minutes', p_extension_minutes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.proctor_reopen_exam_session(UUID, UUID, TEXT, INTEGER)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proctor_reopen_exam_session(UUID, UUID, TEXT, INTEGER)
TO service_role;
