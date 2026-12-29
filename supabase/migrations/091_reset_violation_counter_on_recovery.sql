-- CBT ASTS: reset the active violation counter when a locked session is
-- explicitly reopened by an authorized Admin or assigned Proctor.
-- Historical rows in exam_violations are intentionally never deleted.
-- occurrence_number on exam_violations represents the count within the
-- current tolerance cycle; it may restart after an audited recovery.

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
  v_actor public.profiles%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_new_deadline TIMESTAMPTZ;
  v_expired BOOLEAN;
  v_total_violation_history_count BIGINT;
  v_previous_violation_count INTEGER;
BEGIN
  IF p_session_id IS NULL OR p_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'Parameter pemulihan sesi tidak lengkap.'
      USING ERRCODE = '22023';
  END IF;

  IF NULLIF(BTRIM(COALESCE(p_note, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Catatan pemeriksaan wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  IF p_extension_minutes IS NULL OR p_extension_minutes < 0 OR p_extension_minutes > 120 THEN
    RAISE EXCEPTION 'Waktu tambahan harus 0 sampai 120 menit.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = p_actor_profile_id
  FOR SHARE;

  IF NOT FOUND
     OR v_actor.is_active IS NOT TRUE
     OR v_actor.role::TEXT NOT IN ('admin', 'proctor') THEN
    RAISE EXCEPTION 'Akun petugas tidak aktif atau tidak berwenang memulihkan sesi.'
      USING ERRCODE = '42501';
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

  v_previous_violation_count := COALESCE(v_session.violation_count, 0);

  SELECT COUNT(*)::BIGINT
  INTO v_total_violation_history_count
  FROM public.exam_violations
  WHERE session_id = p_session_id;

  UPDATE public.exam_sessions
  SET
    status = 'started'::public.session_status,
    violation_count = 0,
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
      'violation_count_before_recovery', v_previous_violation_count,
      'violation_count_after_recovery', 0,
      'total_violation_history_count', v_total_violation_history_count,
      'violation_history_preserved', true,
      'previous_deadline_at', v_session.deadline_at,
      'new_deadline_at', v_new_deadline,
      'extension_minutes', p_extension_minutes,
      'was_deadline_expired', v_expired,
      'locked_at', v_session.locked_at,
      'lock_reason', v_session.lock_reason,
      'note', LEFT(BTRIM(p_note), 500)
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', CASE
      WHEN v_expired THEN 'Sesi berhasil dipulihkan dengan waktu tambahan. Hitungan pelanggaran aktif kembali ke 0; seluruh riwayat pelanggaran tetap tersimpan.'
      WHEN p_extension_minutes > 0 THEN 'Sesi berhasil dipulihkan dan batas waktu diperpanjang. Hitungan pelanggaran aktif kembali ke 0; seluruh riwayat pelanggaran tetap tersimpan.'
      ELSE 'Sesi berhasil dibuka kembali. Hitungan pelanggaran aktif kembali ke 0; seluruh riwayat pelanggaran tetap tersimpan.'
    END,
    'session_id', p_session_id,
    'status', 'started',
    'violation_count', 0,
    'previous_violation_count', v_previous_violation_count,
    'total_violation_history_count', v_total_violation_history_count,
    'deadline_at', v_new_deadline,
    'extension_minutes', p_extension_minutes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.proctor_reopen_exam_session(UUID, UUID, TEXT, INTEGER)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proctor_reopen_exam_session(UUID, UUID, TEXT, INTEGER)
TO service_role;

COMMENT ON FUNCTION public.proctor_reopen_exam_session(UUID, UUID, TEXT, INTEGER) IS
'Reopens a locked exam session for an active Admin or Proctor actor, resets the active violation counter to zero, preserves all exam_violations history, and writes an audit log. Service role only.';
