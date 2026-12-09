
-- ============================================================
-- 025_EXAM_AUTO_SUBMISSION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fitur:
-- 1. Mendeteksi sesi yang melewati deadline.
-- 2. Menerima payload jawaban final dari browser saat deadline.
-- 3. Memproses pengumpulan melalui fungsi atomik.
-- 4. Scheduler hanya mendeteksi sesi yang menunggu payload browser.
-- 5. Tidak mengarang jawaban kosong dari server.
--
-- Catatan:
-- Fungsi ini dipanggil oleh backend terjadwal.
-- ============================================================


-- ============================================================
-- 1. INDEX SESI YANG MENUNGGU AUTO-SUBMIT
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_sessions_auto_submit
ON public.exam_sessions (
  deadline_at,
  id
)
WHERE status = 'in_progress';


-- ============================================================
-- 2. FUNCTION AUTO-SUBMIT SATU SESI
-- ============================================================

CREATE OR REPLACE FUNCTION public.auto_submit_exam_session(
  p_session_id UUID,
  p_answers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_result JSONB;
  v_now TIMESTAMPTZ;
BEGIN

  v_now := NOW();

  -- Kunci sesi agar tidak diproses dua kali.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  -- Jika sudah dikumpulkan, jangan diproses ulang.
  IF v_session.status::TEXT IN (
    'submitted',
    'auto_submitted'
  ) THEN
    RETURN jsonb_build_object(
      'success', TRUE,
      'already_submitted', TRUE,
      'session_id', p_session_id
    );
  END IF;

  -- Hanya sesi berjalan yang dapat auto-submit.
  IF v_session.status::TEXT <> 'in_progress' THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'session_id', p_session_id,
      'message', 'Sesi tidak dalam status pengerjaan.'
    );
  END IF;

  -- Pastikan deadline telah lewat.
  IF v_session.deadline_at IS NULL
     OR v_session.deadline_at > v_now THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'session_id', p_session_id,
      'message', 'Waktu asesmen belum berakhir.'
    );
  END IF;

  -- Payload final harus dikirim oleh browser dari IndexedDB.
  -- Scheduler tidak boleh mengirim array kosong sebagai pengganti
  -- jawaban peserta yang masih tersimpan di perangkat.
  IF p_answers IS NULL
     OR jsonb_typeof(p_answers) <> 'array' THEN
    RAISE EXCEPTION 'Payload jawaban final wajib berupa array JSON.';
  END IF;

  -- Proses pengumpulan atomik.
  v_result := public.submit_exam_answers_atomic(
    p_session_id,
    p_answers,
    'auto'
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'session_id', p_session_id,
    'auto_submitted', TRUE,
    'submitted_at', v_now,
    'submission_result', v_result
  );

END;
$$;


-- ============================================================
-- 3. FUNCTION AUTO-SUBMIT BANYAK SESI
-- ============================================================

CREATE OR REPLACE FUNCTION public.process_expired_exam_sessions(
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_waiting INTEGER := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'Batas pemeriksaan harus antara 1 dan 500.';
  END IF;

  -- Scheduler hanya mengidentifikasi sesi kedaluwarsa.
  -- Isi IndexedDB tidak dapat dibaca dari database/server.
  -- Browser peserta harus mengirim payload final melalui Edge Function.
  SELECT COUNT(*)
  INTO v_waiting
  FROM (
    SELECT es.id
    FROM public.exam_sessions es
    WHERE es.status::TEXT = 'in_progress'
      AND es.deadline_at <= NOW()
    ORDER BY es.deadline_at ASC
    LIMIT p_limit
  ) due_sessions;

  RETURN jsonb_build_object(
    'success', TRUE,
    'processed', 0,
    'awaiting_client_submission', v_waiting,
    'note', 'Jawaban final harus dikirim oleh browser dari IndexedDB.',
    'checked_at', NOW()
  );
END;
$$;


-- ============================================================
-- 4. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.auto_submit_exam_session(UUID, JSONB)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.process_expired_exam_sessions(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.auto_submit_exam_session(UUID, JSONB)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.process_expired_exam_sessions(INTEGER)
TO service_role;


-- ============================================================
-- 5. VIEW SESI YANG MENUNGGU AUTO-SUBMIT
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_auto_submission_queue
WITH (security_invoker = true)
AS
SELECT
  es.id AS session_id,
  es.exam_id,
  es.student_id,
  es.started_at,
  es.deadline_at,

  EXTRACT(
    EPOCH FROM (NOW() - es.deadline_at)
  )::BIGINT AS overdue_seconds,

  CASE
    WHEN es.deadline_at <= NOW()
      THEN 'WAITING_AUTO_SUBMIT'
    ELSE 'IN_PROGRESS'
  END AS processing_status

FROM public.exam_sessions es

WHERE es.status::TEXT = 'in_progress';


REVOKE ALL ON public.v_exam_auto_submission_queue
FROM PUBLIC, anon;

GRANT SELECT ON public.v_exam_auto_submission_queue
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
