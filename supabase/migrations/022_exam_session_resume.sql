
-- ============================================================
-- 022_EXAM_SESSION_RESUME.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fitur:
-- 1. Memeriksa sesi ujian peserta.
-- 2. Mengembalikan sesi yang masih berlangsung.
-- 3. Memeriksa batas waktu ujian.
-- 4. Memeriksa status penguncian.
-- 5. Mengembalikan urutan soal yang sudah dibuat.
--
-- Jawaban sementara tetap disimpan di IndexedDB.
-- ============================================================


-- ============================================================
-- 1. INDEX PEMERIKSAAN SESI
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_sessions_resume
ON public.exam_sessions (
  student_id,
  status,
  deadline_at
);


-- ============================================================
-- 2. FUNCTION MELANJUTKAN SESI
-- ============================================================

CREATE OR REPLACE FUNCTION public.resume_exam_session(
  p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_exam public.exams%ROWTYPE;

  v_now TIMESTAMPTZ;
  v_remaining_seconds BIGINT;
  v_question_count INTEGER;
  v_option_count INTEGER;
BEGIN

  v_now := NOW();

  -- Ambil sesi peserta.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  -- Ambil data asesmen.
  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = v_session.exam_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data asesmen tidak ditemukan.';
  END IF;

  -- Sesi yang sudah diserahkan tidak dapat dilanjutkan.
  IF v_session.status::TEXT IN (
    'submitted',
    'auto_submitted'
  ) THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'session_status', v_session.status::TEXT,
      'message', 'Asesmen sudah dikumpulkan.'
    );
  END IF;

  -- Sesi yang sudah dikunci harus ditangani petugas.
  IF v_session.status::TEXT = 'locked' THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'session_status', 'locked',
      'message', 'Sesi dikunci. Hubungi proktor.'
    );
  END IF;

  -- Sesi harus pernah dimulai.
  IF v_session.status::TEXT <> 'in_progress' THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'session_status', v_session.status::TEXT,
      'message', 'Sesi belum dimulai atau tidak dapat dilanjutkan.'
    );
  END IF;

  -- Deadline harus tersedia.
  IF v_session.deadline_at IS NULL THEN
    RAISE EXCEPTION 'Batas waktu sesi tidak tersedia.';
  END IF;

  -- Jika waktu sudah habis, sesi harus segera diproses
  -- melalui mekanisme auto-submit backend.
  IF v_session.deadline_at <= v_now THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'session_status', 'expired',
      'message', 'Waktu asesmen telah berakhir.',
      'deadline_at', v_session.deadline_at
    );
  END IF;

  -- Periksa urutan soal.
  SELECT COUNT(*)
  INTO v_question_count
  FROM public.exam_question_orders
  WHERE session_id = p_session_id;

  IF v_question_count = 0 THEN
    RAISE EXCEPTION 'Urutan soal sesi tidak ditemukan.';
  END IF;

  -- Periksa urutan pilihan jawaban.
  SELECT COUNT(*)
  INTO v_option_count
  FROM public.exam_option_orders
  WHERE session_id = p_session_id;

  -- Perbarui heartbeat.
  UPDATE public.exam_sessions
  SET
    last_heartbeat_at = v_now,
    updated_at = v_now
  WHERE id = p_session_id;

  INSERT INTO public.session_heartbeats (
    session_id,
    last_seen_at,
    connection_state
  )
  VALUES (
    p_session_id,
    v_now,
    'online'
  )
  ON CONFLICT (session_id)
  DO UPDATE SET
    last_seen_at = EXCLUDED.last_seen_at,
    connection_state = EXCLUDED.connection_state;

  -- Hitung sisa waktu berdasarkan waktu server.
  v_remaining_seconds := GREATEST(
    0,
    FLOOR(
      EXTRACT(
        EPOCH FROM (
          v_session.deadline_at - v_now
        )
      )
    )::BIGINT
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'session_id', v_session.id,
    'exam_id', v_exam.id,
    'session_status', v_session.status::TEXT,
    'started_at', v_session.started_at,
    'deadline_at', v_session.deadline_at,
    'server_time', v_now,
    'remaining_seconds', v_remaining_seconds,
    'question_count', v_question_count,
    'option_count', v_option_count,
    'message', 'Sesi asesmen berhasil dipulihkan.'
  );

END;
$$;


-- ============================================================
-- 3. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.resume_exam_session(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.resume_exam_session(UUID)
TO service_role;


-- ============================================================
-- 4. VIEW STATUS PEMULIHAN SESI
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_session_recovery
WITH (security_invoker = true)
AS
SELECT
  es.id AS session_id,
  es.exam_id,
  es.student_id,
  es.status::TEXT AS session_status,
  es.started_at,
  es.deadline_at,
  es.last_heartbeat_at,

  CASE
    WHEN es.status::TEXT = 'in_progress'
      AND es.deadline_at > NOW()
      THEN 'CAN_RESUME'

    WHEN es.status::TEXT = 'in_progress'
      AND es.deadline_at <= NOW()
      THEN 'TIME_EXPIRED'

    WHEN es.status::TEXT = 'locked'
      THEN 'NEEDS_PROCTOR'

    WHEN es.status::TEXT IN (
      'submitted',
      'auto_submitted'
    )
      THEN 'FINISHED'

    ELSE 'NOT_AVAILABLE'
  END AS recovery_status

FROM public.exam_sessions es;


REVOKE ALL ON public.v_exam_session_recovery
FROM PUBLIC, anon;

GRANT SELECT ON public.v_exam_session_recovery
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
