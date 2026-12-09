
-- ============================================================
-- 021_EXAM_SESSION_START.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Proses:
-- 1. Validasi sesi peserta.
-- 2. Validasi status asesmen.
-- 3. Validasi penugasan peserta.
-- 4. Membuat urutan soal jika belum tersedia.
-- 5. Menetapkan waktu mulai dan deadline.
-- 6. Mencegah mulai ulang sesi.
--
-- Dipanggil melalui Edge Function tepercaya.
-- ============================================================


-- ============================================================
-- 1. INDEX UNTUK PEMERIKSAAN SESI
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_sessions_student_exam
ON public.exam_sessions (student_id, exam_id);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_status_deadline
ON public.exam_sessions (status, deadline_at);


-- ============================================================
-- 2. FUNCTION MEMULAI ASESMEN
-- ============================================================

CREATE OR REPLACE FUNCTION public.start_exam_session(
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
  v_deadline TIMESTAMPTZ;

  v_question_count INTEGER;
  v_assignment_valid BOOLEAN;
BEGIN

  v_now := NOW();

  -- Kunci sesi untuk mencegah dua permintaan
  -- memulai sesi yang sama secara bersamaan.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  -- Sesi yang sudah berjalan tidak boleh dibuat ulang.
  IF v_session.status::TEXT = 'in_progress' THEN
    RETURN jsonb_build_object(
      'success', TRUE,
      'already_started', TRUE,
      'session_id', v_session.id,
      'started_at', v_session.started_at,
      'deadline_at', v_session.deadline_at
    );
  END IF;

  -- Hanya sesi yang belum dimulai yang dapat dimulai.
  IF v_session.status::TEXT <> 'not_started' THEN
    RAISE EXCEPTION
      'Sesi tidak dapat dimulai dengan status saat ini: %',
      v_session.status;
  END IF;

  -- Ambil konfigurasi asesmen.
  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = v_session.exam_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asesmen tidak ditemukan.';
  END IF;

  -- Asesmen harus sudah dipublikasikan atau berjalan.
  IF v_exam.status::TEXT NOT IN ('published', 'ongoing') THEN
    RAISE EXCEPTION 'Asesmen belum tersedia.';
  END IF;

  -- Validasi waktu pelaksanaan.
  IF v_exam.starts_at IS NOT NULL
     AND v_now < v_exam.starts_at THEN
    RAISE EXCEPTION 'Asesmen belum memasuki waktu mulai.';
  END IF;

  IF v_exam.ends_at IS NOT NULL
     AND v_now >= v_exam.ends_at THEN
    RAISE EXCEPTION 'Waktu pelaksanaan asesmen telah berakhir.';
  END IF;

  -- Pastikan durasi valid.
  IF v_exam.duration_minutes IS NULL
     OR v_exam.duration_minutes <= 0 THEN
    RAISE EXCEPTION 'Durasi asesmen belum dikonfigurasi.';
  END IF;

  -- Validasi penugasan peserta.
  SELECT EXISTS (
    SELECT 1
    FROM public.exam_assignments ea
    JOIN public.students s
      ON s.id = ea.student_id
    WHERE ea.exam_id = v_session.exam_id
      AND ea.student_id = v_session.student_id
      AND ea.is_eligible = TRUE
      AND s.is_active = TRUE
  )
  INTO v_assignment_valid;

  IF NOT v_assignment_valid THEN
    RAISE EXCEPTION 'Peserta tidak memiliki hak mengikuti asesmen.';
  END IF;

  -- Buat urutan soal untuk peserta.
  IF NOT EXISTS (
    SELECT 1
    FROM public.exam_question_orders
    WHERE session_id = p_session_id
  ) THEN

    PERFORM public.generate_exam_question_order(
      p_session_id
    );

  END IF;

  -- Pastikan soal tersedia.
  SELECT COUNT(*)
  INTO v_question_count
  FROM public.exam_question_orders
  WHERE session_id = p_session_id;

  IF v_question_count = 0 THEN
    RAISE EXCEPTION 'Soal asesmen belum tersedia.';
  END IF;

  -- Hitung deadline berdasarkan durasi ujian.
  v_deadline := v_now
    + make_interval(mins => v_exam.duration_minutes);

  -- Jika jadwal asesmen berakhir lebih dahulu,
  -- deadline mengikuti akhir jadwal.
  IF v_exam.ends_at IS NOT NULL
     AND v_exam.ends_at < v_deadline THEN
    v_deadline := v_exam.ends_at;
  END IF;

  IF v_deadline <= v_now THEN
    RAISE EXCEPTION 'Waktu pengerjaan sudah berakhir.';
  END IF;

  -- Perbarui sesi.
  UPDATE public.exam_sessions
  SET
    status = 'in_progress',
    started_at = v_now,
    deadline_at = v_deadline,
    last_heartbeat_at = v_now,
    updated_at = v_now
  WHERE id = p_session_id;

  -- Catat aktivitas.
  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  SELECT
    s.profile_id,
    'START_EXAM_SESSION',
    'exam_sessions',
    p_session_id,
    jsonb_build_object(
      'exam_id', v_exam.id,
      'started_at', v_now,
      'deadline_at', v_deadline,
      'question_count', v_question_count
    ),
    v_now
  FROM public.students s
  WHERE s.id = v_session.student_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'already_started', FALSE,
    'session_id', p_session_id,
    'started_at', v_now,
    'deadline_at', v_deadline,
    'duration_minutes', v_exam.duration_minutes,
    'question_count', v_question_count
  );

END;
$$;


-- ============================================================
-- 3. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.start_exam_session(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.start_exam_session(UUID)
TO service_role;


-- ============================================================
-- SELESAI
-- ============================================================
