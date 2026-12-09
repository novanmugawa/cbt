
-- ============================================================
-- 025_EXAM_AUTO_SUBMISSION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fitur:
-- 1. Mendeteksi sesi yang melewati deadline.
-- 2. Mengumpulkan jawaban secara otomatis.
-- 3. Menggunakan snapshot sinkronisasi terakhir.
-- 4. Memproses pengumpulan melalui fungsi atomik.
-- 5. Mencegah pengumpulan berulang.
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
  p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_snapshot public.exam_answer_sync%ROWTYPE;
  v_answers JSONB;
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

  -- Ambil snapshot terakhir.
  SELECT *
  INTO v_snapshot
  FROM public.exam_answer_sync
  WHERE session_id = p_session_id;

  IF FOUND THEN
    v_answers := v_snapshot.answer_snapshot;
  ELSE
    v_answers := '[]'::JSONB;
  END IF;

  -- Proses pengumpulan atomik.
  v_result := public.submit_exam_answers_atomic(
    p_session_id,
    v_answers,
    'auto'
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'session_id', p_session_id,
    'auto_submitted', TRUE,
    'submitted_at', v_now,
    'sync_version', COALESCE(v_snapshot.sync_version, 0),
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
  v_session_id UUID;
  v_processed INTEGER := 0;
  v_failed INTEGER := 0;
  v_result JSONB;
BEGIN

  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'Batas pemrosesan harus antara 1 dan 500.';
  END IF;

  FOR v_session_id IN
    SELECT es.id
    FROM public.exam_sessions es
    WHERE es.status::TEXT = 'in_progress'
      AND es.deadline_at <= NOW()
    ORDER BY es.deadline_at ASC
    LIMIT p_limit
  LOOP

    BEGIN
      v_result := public.auto_submit_exam_session(
        v_session_id
      );

      IF COALESCE(
        (v_result->>'success')::BOOLEAN,
        FALSE
      ) THEN
        v_processed := v_processed + 1;
      ELSE
        v_failed := v_failed + 1;
      END IF;

    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
    END;

  END LOOP;

  RETURN jsonb_build_object(
    'success', TRUE,
    'processed', v_processed,
    'failed', v_failed,
    'checked_at', NOW()
  );

END;
$$;


-- ============================================================
-- 4. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.auto_submit_exam_session(UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.process_expired_exam_sessions(INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.auto_submit_exam_session(UUID)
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
