
-- ============================================================
-- 006_EXAM_MONITORING_FUNCTIONS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fungsi:
-- 1. Memperbarui heartbeat peserta.
-- 2. Mencatat pelanggaran asesmen.
-- 3. Mengunci sesi setelah batas pelanggaran terlampaui.
-- 4. Menyediakan ringkasan pemantauan untuk proktor.
--
-- Pemanggil:
-- Supabase Edge Functions
--
-- Semua fungsi menggunakan SECURITY DEFINER.
-- Akses RPC dibatasi untuk service_role.
-- ============================================================


-- ============================================================
-- 1. FUNGSI HEARTBEAT PESERTA
--
-- Dipanggil setiap 20 detik oleh aplikasi peserta.
-- Tidak menyimpan jawaban, hanya status koneksi.
-- ============================================================

CREATE OR REPLACE FUNCTION public.update_exam_heartbeat(
  p_session_id UUID,
  p_connection_state TEXT DEFAULT 'online',
  p_client_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN

  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'ID sesi wajib diisi.';
  END IF;

  IF p_connection_state NOT IN (
    'online',
    'offline',
    'unstable'
  ) THEN
    RAISE EXCEPTION 'Status koneksi tidak valid.';
  END IF;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  IF v_session.status::TEXT NOT IN (
    'in_progress',
    'locked'
  ) THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'message', 'Sesi tidak sedang berlangsung.',
      'status', v_session.status::TEXT
    );
  END IF;

  UPDATE public.exam_sessions
  SET
    last_heartbeat_at = v_now,
    updated_at = v_now
  WHERE id = p_session_id;

  INSERT INTO public.session_heartbeats (
    session_id,
    last_seen_at,
    connection_state,
    client_metadata
  )
  VALUES (
    p_session_id,
    v_now,
    p_connection_state,
    COALESCE(p_client_metadata, '{}'::JSONB)
  )
  ON CONFLICT (session_id)
  DO UPDATE SET
    last_seen_at = EXCLUDED.last_seen_at,
    connection_state = EXCLUDED.connection_state,
    client_metadata = EXCLUDED.client_metadata;

  RETURN jsonb_build_object(
    'success', TRUE,
    'sessionId', p_session_id,
    'connectionState', p_connection_state,
    'lastSeenAt', v_now
  );

END;
$$;


-- ============================================================
-- 2. FUNGSI PENCATATAN PELANGGARAN
--
-- Toleransi default proyek: 3 pelanggaran.
-- Peserta dikunci pada pelanggaran ke-4.
--
-- Jenis pelanggaran:
-- tab_switch
-- window_blur
-- fullscreen_exit
-- visibility_hidden
-- copy_attempt
-- context_menu
-- multiple_screen
-- ============================================================

CREATE OR REPLACE FUNCTION public.record_exam_violation(
  p_session_id UUID,
  p_violation_type TEXT,
  p_details JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_exam public.exams%ROWTYPE;

  v_max_violations INTEGER;
  v_new_count INTEGER;
  v_action TEXT;

  v_violation_type public.violation_type;
  v_actor_profile_id UUID;
  v_now TIMESTAMPTZ := NOW();
BEGIN

  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'ID sesi wajib diisi.';
  END IF;

  BEGIN
    v_violation_type :=
      p_violation_type::public.violation_type;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Jenis pelanggaran tidak valid.';
  END;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  IF v_session.status::TEXT <> 'in_progress' THEN
    RAISE EXCEPTION 'Sesi tidak sedang berlangsung.';
  END IF;

  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = v_session.exam_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asesmen tidak ditemukan.';
  END IF;

  v_max_violations :=
    COALESCE(v_exam.max_violations, 3);

  IF v_max_violations < 0 THEN
    v_max_violations := 3;
  END IF;

  v_new_count := v_session.violation_count + 1;

  IF v_new_count > v_max_violations THEN
    v_action := 'locked';
  ELSE
    v_action := 'warning';
  END IF;

  INSERT INTO public.exam_violations (
    session_id,
    violation_type,
    details,
    occurrence_number,
    action_taken,
    occurred_at
  )
  VALUES (
    p_session_id,
    v_violation_type,
    COALESCE(p_details, '{}'::JSONB),
    v_new_count,
    v_action,
    v_now
  );

  UPDATE public.exam_sessions
  SET
    violation_count = v_new_count,

    status = CASE
      WHEN v_action = 'locked'
        THEN 'locked'::public.exam_session_status
      ELSE status
    END,

    locked_at = CASE
      WHEN v_action = 'locked'
        THEN v_now
      ELSE locked_at
    END,

    lock_reason = CASE
      WHEN v_action = 'locked'
        THEN 'Batas pelanggaran asesmen terlampaui.'
      ELSE lock_reason
    END,

    updated_at = v_now

  WHERE id = p_session_id;

  SELECT s.profile_id
  INTO v_actor_profile_id
  FROM public.students s
  WHERE s.id = v_session.student_id;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  VALUES (
    v_actor_profile_id,
    'exam_violation_recorded',
    'exam_sessions',
    p_session_id,
    jsonb_build_object(
      'violation_type', p_violation_type,
      'violation_count', v_new_count,
      'max_violations', v_max_violations,
      'action', v_action
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'sessionId', p_session_id,
    'violationCount', v_new_count,
    'maxViolations', v_max_violations,
    'remainingTolerance',
      GREATEST(v_max_violations - v_new_count, 0),
    'action', v_action,
    'locked', v_action = 'locked',
    'message', CASE
      WHEN v_action = 'locked'
        THEN 'Sesi dikunci karena batas pelanggaran terlampaui.'
      ELSE 'Pelanggaran tercatat.'
    END
  );

END;
$$;


-- ============================================================
-- 3. FUNGSI RINGKASAN PEMANTAUAN PROKTOR
--
-- Menghasilkan ringkasan peserta berdasarkan asesmen.
-- Edge Function tetap harus memverifikasi bahwa pengguna
-- adalah admin atau proktor yang ditugaskan.
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_exam_monitoring_summary(
  p_exam_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result JSONB;
BEGIN

  IF p_exam_id IS NULL THEN
    RAISE EXCEPTION 'ID asesmen wajib diisi.';
  END IF;

  SELECT jsonb_build_object(

    'examId', p_exam_id,

    'totalParticipants', (
      SELECT COUNT(*)
      FROM public.exam_assignments ea
      WHERE ea.exam_id = p_exam_id
        AND ea.is_eligible = TRUE
    ),

    'notStarted', (
      SELECT COUNT(*)
      FROM public.exam_assignments ea
      WHERE ea.exam_id = p_exam_id
        AND ea.is_eligible = TRUE
        AND NOT EXISTS (
          SELECT 1
          FROM public.exam_sessions es
          WHERE es.exam_id = ea.exam_id
            AND es.student_id = ea.student_id
        )
    ),

    'inProgress', (
      SELECT COUNT(*)
      FROM public.exam_sessions es
      WHERE es.exam_id = p_exam_id
        AND es.status::TEXT = 'in_progress'
    ),

    'locked', (
      SELECT COUNT(*)
      FROM public.exam_sessions es
      WHERE es.exam_id = p_exam_id
        AND es.status::TEXT = 'locked'
    ),

    'submitted', (
      SELECT COUNT(*)
      FROM public.exam_sessions es
      WHERE es.exam_id = p_exam_id
        AND es.status::TEXT IN (
          'submitted',
          'auto_submitted'
        )
    ),

    'expired', (
      SELECT COUNT(*)
      FROM public.exam_sessions es
      WHERE es.exam_id = p_exam_id
        AND es.status::TEXT = 'expired'
    ),

    'online', (
      SELECT COUNT(*)
      FROM public.exam_sessions es
      JOIN public.session_heartbeats hb
        ON hb.session_id = es.id
      WHERE es.exam_id = p_exam_id
        AND es.status::TEXT = 'in_progress'
        AND hb.connection_state = 'online'
        AND hb.last_seen_at >= NOW() - INTERVAL '60 seconds'
    ),

    'offline', (
      SELECT COUNT(*)
      FROM public.exam_sessions es
      LEFT JOIN public.session_heartbeats hb
        ON hb.session_id = es.id
      WHERE es.exam_id = p_exam_id
        AND es.status::TEXT = 'in_progress'
        AND (
          hb.session_id IS NULL
          OR hb.last_seen_at < NOW() - INTERVAL '60 seconds'
          OR hb.connection_state = 'offline'
        )
    ),

    'totalViolations', (
      SELECT COUNT(*)
      FROM public.exam_violations ev
      JOIN public.exam_sessions es
        ON es.id = ev.session_id
      WHERE es.exam_id = p_exam_id
    )

  )
  INTO v_result;

  RETURN COALESCE(v_result, '{}'::JSONB);

END;
$$;


-- ============================================================
-- 4. BATASI PEMANGGILAN FUNGSI
-- ============================================================

REVOKE ALL ON FUNCTION
public.update_exam_heartbeat(UUID, TEXT, JSONB)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.record_exam_violation(UUID, TEXT, JSONB)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_exam_monitoring_summary(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.update_exam_heartbeat(UUID, TEXT, JSONB)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.record_exam_violation(UUID, TEXT, JSONB)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.get_exam_monitoring_summary(UUID)
TO service_role;


-- ============================================================
-- SELESAI
--
-- Catatan:
-- - Heartbeat direncanakan setiap 20 detik.
-- - Batas pelanggaran default adalah 3.
-- - Pelanggaran ke-4 mengunci sesi.
-- - Fungsi monitoring harus dipanggil melalui Edge Function.
-- - Jangan jalankan sebelum seluruh migration diaudit.
-- ============================================================
