
-- ============================================================
-- 005_EXAM_GRADING_FUNCTIONS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fungsi:
-- 1. Memvalidasi guru dan mata pelajaran.
-- 2. Memvalidasi sesi dan soal esai.
-- 3. Memvalidasi batas nilai.
-- 4. Menyimpan nilai dan umpan balik guru.
-- 5. Menghitung ulang rekap nilai peserta.
-- 6. Memperbarui status penilaian esai.
--
-- Pemanggil:
-- Supabase Edge Function exam-grade
-- ============================================================


CREATE OR REPLACE FUNCTION public.grade_essay_answer_atomic(
  p_answer_id UUID,
  p_score NUMERIC,
  p_feedback TEXT DEFAULT NULL,
  p_teacher_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_answer public.exam_answers%ROWTYPE;
  v_question public.questions%ROWTYPE;
  v_session public.exam_sessions%ROWTYPE;
  v_exam public.exams%ROWTYPE;

  v_mcq_score NUMERIC := 0;
  v_essay_score NUMERIC := 0;
  v_max_score NUMERIC := 0;

  v_essay_total INTEGER := 0;
  v_essay_graded_count INTEGER := 0;

  v_finalized BOOLEAN := FALSE;
  v_now TIMESTAMPTZ := NOW();

BEGIN

  -- ----------------------------------------------------------
  -- 1. Validasi parameter
  -- ----------------------------------------------------------

  IF p_answer_id IS NULL THEN
    RAISE EXCEPTION 'ID jawaban wajib diisi.';
  END IF;

  IF p_teacher_id IS NULL THEN
    RAISE EXCEPTION 'ID guru wajib diisi.';
  END IF;

  IF p_score IS NULL OR p_score < 0 THEN
    RAISE EXCEPTION 'Nilai tidak valid.';
  END IF;

  IF p_feedback IS NOT NULL AND LENGTH(p_feedback) > 5000 THEN
    RAISE EXCEPTION 'Umpan balik terlalu panjang.';
  END IF;


  -- ----------------------------------------------------------
  -- 2. Validasi akun guru
  -- ----------------------------------------------------------

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_teacher_id
      AND p.role = 'teacher'::public.user_role
      AND p.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Akun guru tidak aktif atau tidak valid.';
  END IF;


  -- ----------------------------------------------------------
  -- 3. Ambil jawaban dan kunci baris
  -- ----------------------------------------------------------

  SELECT *
  INTO v_answer
  FROM public.exam_answers
  WHERE id = p_answer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data jawaban tidak ditemukan.';
  END IF;


  -- ----------------------------------------------------------
  -- 4. Ambil soal
  -- ----------------------------------------------------------

  SELECT *
  INTO v_question
  FROM public.questions
  WHERE id = v_answer.question_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data soal tidak ditemukan.';
  END IF;

  IF v_question.question_type::TEXT <> 'essay' THEN
    RAISE EXCEPTION 'Hanya soal esai yang dapat dinilai dengan fungsi ini.';
  END IF;


  -- ----------------------------------------------------------
  -- 5. Ambil sesi dan asesmen
  -- ----------------------------------------------------------

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = v_answer.session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = v_session.exam_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data asesmen tidak ditemukan.';
  END IF;


  -- ----------------------------------------------------------
  -- 6. Validasi kewenangan guru
  -- Guru hanya boleh menilai mata pelajaran yang diampu.
  -- ----------------------------------------------------------

  IF NOT EXISTS (
    SELECT 1
    FROM public.teacher_subjects ts
    WHERE ts.teacher_profile_id = p_teacher_id
      AND ts.subject_id = v_exam.subject_id
  ) THEN
    RAISE EXCEPTION 'Guru tidak memiliki kewenangan menilai mata pelajaran ini.';
  END IF;


  -- ----------------------------------------------------------
  -- 7. Validasi nilai
  -- ----------------------------------------------------------

  IF p_score > v_question.points THEN
    RAISE EXCEPTION
      'Nilai melebihi poin maksimal soal. Maksimal: %',
      v_question.points;
  END IF;


  -- ----------------------------------------------------------
  -- 8. Simpan nilai esai
  -- ----------------------------------------------------------

  UPDATE public.exam_answers
  SET
    awarded_points = p_score,
    graded_by = p_teacher_id,
    graded_at = v_now,
    teacher_feedback = NULLIF(BTRIM(p_feedback), ''),
    updated_at = v_now
  WHERE id = p_answer_id;


  -- ----------------------------------------------------------
  -- 9. Hitung ulang nilai seluruh sesi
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

    COUNT(*) FILTER (
      WHERE q.question_type::TEXT = 'essay'
    ),

    COUNT(*) FILTER (
      WHERE q.question_type::TEXT = 'essay'
        AND a.graded_at IS NOT NULL
    )

  INTO
    v_mcq_score,
    v_essay_score,
    v_max_score,
    v_essay_total,
    v_essay_graded_count

  FROM public.exam_question_orders qo

  JOIN public.questions q
    ON q.id = qo.question_id

  LEFT JOIN public.exam_answers a
    ON a.session_id = qo.session_id
    AND a.question_id = qo.question_id

  WHERE qo.session_id = v_answer.session_id;


  -- ----------------------------------------------------------
  -- 10. Periksa apakah semua esai telah dinilai
  -- ----------------------------------------------------------

  v_finalized := (v_essay_total = v_essay_graded_count);


  -- ----------------------------------------------------------
  -- 11. Perbarui rekap nilai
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
    v_answer.session_id,
    v_mcq_score,
    v_essay_score,
    v_mcq_score + v_essay_score,
    v_max_score,
    v_finalized,
    CASE
      WHEN v_finalized THEN v_now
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
  -- 12. Catat aktivitas penilaian
  -- ----------------------------------------------------------

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  VALUES (
    p_teacher_id,
    'essay_answer_graded',
    'exam_answers',
    p_answer_id,
    jsonb_build_object(
      'session_id', v_answer.session_id,
      'question_id', v_answer.question_id,
      'score', p_score,
      'maximum_score', v_question.points,
      'essay_graded', v_finalized
    ),
    v_now
  );


  -- ----------------------------------------------------------
  -- 13. Kembalikan hasil
  -- ----------------------------------------------------------

  RETURN jsonb_build_object(
    'success', TRUE,
    'message', 'Jawaban esai berhasil dinilai.',
    'answerId', p_answer_id,
    'sessionId', v_answer.session_id,
    'score', p_score,
    'maximumScore', v_question.points,
    'mcqScore', v_mcq_score,
    'essayScore', v_essay_score,
    'totalScore', v_mcq_score + v_essay_score,
    'maxScore', v_max_score,
    'gradedEssayCount', v_essay_graded_count,
    'totalEssayCount', v_essay_total,
    'essayGraded', v_finalized
  );

END;
$$;


-- ============================================================
-- 14. BATASI AKSES FUNGSI
-- Hanya service_role yang boleh memanggil fungsi ini.
-- Edge Function wajib memverifikasi identitas dan peran guru
-- sebelum meneruskan permintaan ke RPC.
-- ============================================================

REVOKE ALL ON FUNCTION
public.grade_essay_answer_atomic(UUID, NUMERIC, TEXT, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.grade_essay_answer_atomic(UUID, NUMERIC, TEXT, UUID)
TO service_role;


-- ============================================================
-- SELESAI
-- Jangan jalankan sebelum seluruh migration diaudit.
-- ============================================================
