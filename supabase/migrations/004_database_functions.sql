
-- ============================================================
-- 004_DATABASE_FUNCTIONS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fungsi:
-- 1. Mengumpulkan jawaban peserta secara atomik.
-- 2. Memvalidasi kepemilikan sesi dan soal.
-- 3. Memeriksa pilihan jawaban.
-- 4. Menghitung nilai pilihan ganda.
-- 5. Menyimpan hasil sementara untuk esai.
-- 6. Memperbarui status sesi dan rekap nilai.
--
-- Pemanggil:
-- Supabase Edge Function exam-submit
--
-- Hak akses:
-- Hanya service_role.
-- ============================================================


-- ============================================================
-- 1. FUNGSI PENGUMPULAN JAWABAN
-- ============================================================

CREATE OR REPLACE FUNCTION public.submit_exam_answers_atomic(
  p_session_id UUID,
  p_answers JSONB,
  p_submit_type TEXT DEFAULT 'manual'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_actor_profile_id UUID;

  v_mcq_score NUMERIC := 0;
  v_essay_score NUMERIC := 0;
  v_max_score NUMERIC := 0;

  v_has_essay BOOLEAN := FALSE;
  v_essay_graded BOOLEAN := TRUE;

  v_question_count INTEGER := 0;
  v_answer_count INTEGER := 0;
  v_invalid_count INTEGER := 0;
  v_duplicate_count INTEGER := 0;

  v_now TIMESTAMPTZ := NOW();
BEGIN

  -- ----------------------------------------------------------
  -- A. Validasi parameter
  -- ----------------------------------------------------------

  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'ID sesi wajib diisi.';
  END IF;

  IF p_submit_type NOT IN ('manual', 'auto') THEN
    RAISE EXCEPTION 'Jenis pengumpulan tidak valid.';
  END IF;

  IF p_answers IS NULL THEN
    p_answers := '[]'::JSONB;
  END IF;

  IF jsonb_typeof(p_answers) <> 'array' THEN
    RAISE EXCEPTION 'Format jawaban harus berupa array JSON.';
  END IF;


  -- ----------------------------------------------------------
  -- B. Kunci sesi agar tidak terjadi pengumpulan ganda
  -- ----------------------------------------------------------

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
    'locked',
    'expired'
  ) THEN
    RAISE EXCEPTION 'Sesi tidak dapat dikumpulkan pada status ini.';
  END IF;


  -- ----------------------------------------------------------
  -- C. Validasi waktu pengumpulan
  -- ----------------------------------------------------------

  IF p_submit_type = 'manual' THEN

    IF v_session.status::TEXT <> 'in_progress' THEN
      RAISE EXCEPTION 'Pengumpulan manual tidak diizinkan.';
    END IF;

    IF v_session.deadline_at IS NOT NULL
       AND v_now > v_session.deadline_at THEN
      RAISE EXCEPTION 'Waktu asesmen telah berakhir.';
    END IF;

  ELSIF p_submit_type = 'auto' THEN

    IF v_session.status::TEXT NOT IN ('locked', 'expired')
       AND (
         v_session.deadline_at IS NULL
         OR v_now < v_session.deadline_at
       ) THEN
      RAISE EXCEPTION 'Pengumpulan otomatis belum memenuhi syarat.';
    END IF;

  END IF;


  -- ----------------------------------------------------------
  -- D. Validasi jumlah dan format jawaban
  -- ----------------------------------------------------------

  SELECT COUNT(*)
  INTO v_answer_count
  FROM jsonb_array_elements(p_answers) AS item;

  IF v_answer_count > 1000 THEN
    RAISE EXCEPTION 'Jumlah jawaban melebihi batas.';
  END IF;

  -- Pastikan setiap jawaban memiliki questionId.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE NULLIF(item->>'questionId', '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Ada jawaban tanpa questionId.';
  END IF;

  -- Pastikan tidak ada questionId duplikat.
  WITH provided AS (
    SELECT (item->>'questionId')::UUID AS question_id
    FROM jsonb_array_elements(p_answers) AS item
  )
  SELECT COUNT(*)
  INTO v_duplicate_count
  FROM (
    SELECT question_id
    FROM provided
    GROUP BY question_id
    HAVING COUNT(*) > 1
  ) duplicates;

  IF v_duplicate_count > 0 THEN
    RAISE EXCEPTION 'Terdapat questionId duplikat.';
  END IF;


  -- ----------------------------------------------------------
  -- E. Pastikan semua soal berasal dari sesi peserta
  -- ----------------------------------------------------------

  WITH provided AS (
    SELECT (item->>'questionId')::UUID AS question_id
    FROM jsonb_array_elements(p_answers) AS item
  )
  SELECT COUNT(*)
  INTO v_invalid_count
  FROM provided p
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.exam_question_orders qo
    WHERE qo.session_id = p_session_id
      AND qo.question_id = p.question_id
  );

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Ada jawaban untuk soal di luar sesi asesmen.';
  END IF;


  -- ----------------------------------------------------------
  -- F. Validasi pilihan jawaban pilihan ganda
  -- ----------------------------------------------------------

  WITH provided AS (
    SELECT
      (item->>'questionId')::UUID AS question_id,
      CASE
        WHEN item ? 'answer'
          AND item->'answer' <> 'null'::JSONB
        THEN item->'answer'
        ELSE NULL
      END AS grading_data
    FROM jsonb_array_elements(p_answers) AS item
  )
  SELECT COUNT(*)
  INTO v_invalid_count
  FROM provided p
  JOIN public.questions q
    ON q.id = p.question_id
  WHERE q.question_type::TEXT = 'multiple_choice'
    AND p.grading_data IS NOT NULL
    AND p.grading_data ? 'optionId'
    AND NOT EXISTS (
      SELECT 1
      FROM public.question_options qo
      WHERE qo.id = (p.grading_data->>'optionId')::UUID
        AND qo.question_id = p.question_id
    );

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Ada pilihan jawaban yang tidak sesuai dengan soal.';
  END IF;


  -- ----------------------------------------------------------
  -- G. Simpan seluruh jawaban
  --
  -- Soal yang tidak dijawab tetap dicatat dengan answer_data
  -- NULL agar rekap mencakup seluruh soal dalam sesi.
  -- ----------------------------------------------------------

  INSERT INTO public.exam_answers (
    session_id,
    question_id,
    answer_data,
    is_doubtful,
    is_correct,
    awarded_points,
    submitted_at,
    updated_at
  )
  SELECT
    p_session_id,
    qo.question_id,
    p.answer_data,
    COALESCE(p.is_doubtful, FALSE),

    CASE
      WHEN q.question_type::TEXT = 'multiple_choice'
        THEN COALESCE(correct_option.is_correct, FALSE)
      ELSE NULL
    END,

    CASE
      WHEN q.question_type::TEXT = 'multiple_choice'
        THEN
          CASE
            WHEN COALESCE(correct_option.is_correct, FALSE)
              THEN q.points
            ELSE 0
          END
      ELSE NULL
    END,

    v_now,
    v_now

  FROM public.exam_question_orders qo

  JOIN public.questions q
    ON q.id = qo.question_id

  LEFT JOIN LATERAL (
    SELECT
      (item->'answerData') AS answer_data,
      (item->'answer') AS grading_data,
      COALESCE(
        (item->>'isDoubtful')::BOOLEAN,
        FALSE
      ) AS is_doubtful
    FROM jsonb_array_elements(p_answers) AS item
    WHERE (item->>'questionId')::UUID = qo.question_id
    LIMIT 1
  ) p ON TRUE

  LEFT JOIN public.question_options correct_option
    ON correct_option.id =
       CASE
         WHEN p.grading_data ? 'optionId'
         THEN (p.grading_data->>'optionId')::UUID
         ELSE NULL
       END
    AND correct_option.question_id = qo.question_id
    AND correct_option.is_correct = TRUE

  WHERE qo.session_id = p_session_id

  ON CONFLICT (session_id, question_id)
  DO UPDATE SET
    answer_data = EXCLUDED.answer_data,
    is_doubtful = EXCLUDED.is_doubtful,
    is_correct = EXCLUDED.is_correct,
    awarded_points = EXCLUDED.awarded_points,
    submitted_at = EXCLUDED.submitted_at,
    updated_at = EXCLUDED.updated_at;


  -- ----------------------------------------------------------
  -- H. Hitung nilai pilihan ganda dan esai
  -- ----------------------------------------------------------

  SELECT
    COALESCE(
      SUM(
        CASE
          WHEN q.question_type::TEXT = 'multiple_choice'
            THEN COALESCE(a.awarded_points, 0)
          ELSE 0
        END
      ), 0
    ),

    COALESCE(
      SUM(
        CASE
          WHEN q.question_type::TEXT = 'essay'
            THEN COALESCE(a.awarded_points, 0)
          ELSE 0
        END
      ), 0
    ),

    COALESCE(SUM(q.points), 0),

    COALESCE(
      BOOL_OR(q.question_type::TEXT = 'essay'),
      FALSE
    )

  INTO
    v_mcq_score,
    v_essay_score,
    v_max_score,
    v_has_essay

  FROM public.exam_question_orders qo

  JOIN public.questions q
    ON q.id = qo.question_id

  LEFT JOIN public.exam_answers a
    ON a.session_id = qo.session_id
    AND a.question_id = qo.question_id

  WHERE qo.session_id = p_session_id;


  -- Esai belum dianggap selesai dinilai.
  IF v_has_essay THEN

    SELECT NOT EXISTS (
      SELECT 1
      FROM public.exam_question_orders qo
      JOIN public.questions q
        ON q.id = qo.question_id
      LEFT JOIN public.exam_answers a
        ON a.session_id = qo.session_id
        AND a.question_id = qo.question_id
      WHERE qo.session_id = p_session_id
        AND q.question_type::TEXT = 'essay'
        AND a.graded_at IS NULL
    )
    INTO v_essay_graded;

  ELSE
    v_essay_graded := TRUE;
  END IF;


  -- ----------------------------------------------------------
  -- I. Perbarui status sesi
  -- ----------------------------------------------------------

  UPDATE public.exam_sessions
  SET
    status = CASE
      WHEN p_submit_type = 'auto'
        THEN 'auto_submitted'::public.exam_session_status
      ELSE 'submitted'::public.exam_session_status
    END,
    submitted_at = v_now,
    updated_at = v_now
  WHERE id = p_session_id;


  -- ----------------------------------------------------------
  -- J. Simpan rekap nilai
  -- ----------------------------------------------------------

  INSERT INTO public.exam_results (
    session_id,
    mcq_score,
    essay_score,
    total_score,
    max_score,
    essay_graded,
    finalized_at,
    created_at,
    updated_at
  )
  VALUES (
    p_session_id,
    v_mcq_score,
    v_essay_score,
    v_mcq_score + v_essay_score,
    v_max_score,
    v_essay_graded,
    CASE
      WHEN v_essay_graded THEN v_now
      ELSE NULL
    END,
    v_now,
    v_now
  )

  ON CONFLICT (session_id)
  DO UPDATE SET
    mcq_score = EXCLUDED.mcq_score,
    essay_score = EXCLUDED.essay_score,
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    essay_graded = EXCLUDED.essay_graded,
    finalized_at = EXCLUDED.finalized_at,
    updated_at = EXCLUDED.updated_at;


  -- ----------------------------------------------------------
  -- K. Catat aktivitas pengumpulan
  -- actor_profile_id mereferensikan profiles.id, bukan students.id.
  -- ----------------------------------------------------------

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
    'exam_submitted',
    'exam_sessions',
    p_session_id,
    jsonb_build_object(
      'submit_type', p_submit_type,
      'question_count', (
        SELECT COUNT(*)
        FROM public.exam_question_orders
        WHERE session_id = p_session_id
      ),
      'mcq_score', v_mcq_score,
      'essay_score', v_essay_score,
      'max_score', v_max_score
    ),
    v_now
  );


  -- ----------------------------------------------------------
  -- L. Kembalikan hasil
  -- ----------------------------------------------------------

  SELECT COUNT(*)
  INTO v_question_count
  FROM public.exam_question_orders
  WHERE session_id = p_session_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'message', 'Jawaban berhasil dikumpulkan.',
    'sessionId', p_session_id,
    'status', CASE
      WHEN p_submit_type = 'auto'
        THEN 'auto_submitted'
      ELSE 'submitted'
    END,
    'questionCount', v_question_count,
    'mcqScore', v_mcq_score,
    'essayScore', v_essay_score,
    'totalScore', v_mcq_score + v_essay_score,
    'maxScore', v_max_score,
    'essayGraded', v_essay_graded
  );

END;
$$;


-- ============================================================
-- 2. BATASI PEMANGGILAN FUNGSI
-- Fungsi hanya boleh dipanggil oleh Edge Function dengan
-- service_role. Browser peserta tidak boleh memanggil RPC ini.
-- ============================================================

REVOKE ALL ON FUNCTION
public.submit_exam_answers_atomic(UUID, JSONB, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.submit_exam_answers_atomic(UUID, JSONB, TEXT)
TO service_role;


-- ============================================================
-- SELESAI
-- Fungsi ini perlu diuji dan diintegrasikan ke exam-submit.
-- Jangan jalankan sebelum seluruh migration diaudit.
-- ============================================================
