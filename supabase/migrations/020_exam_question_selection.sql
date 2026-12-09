
-- ============================================================
-- 020_EXAM_QUESTION_SELECTION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fitur:
-- 1. Memilih soal dari bank soal.
-- 2. Memisahkan soal pilihan ganda dan esai.
-- 3. Mengacak soal per peserta.
-- 4. Membuat urutan pilihan jawaban per peserta.
-- 5. Mencegah pembuatan urutan ganda.
--
-- Fungsi hanya untuk backend tepercaya.
-- ============================================================


-- ============================================================
-- 1. INDEX BANK SOAL
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_questions_subject_active_type
ON public.questions (
  subject_id,
  is_active,
  question_type
);

CREATE INDEX IF NOT EXISTS idx_question_options_question
ON public.question_options (
  question_id,
  sort_order
);

CREATE INDEX IF NOT EXISTS idx_exam_question_orders_session
ON public.exam_question_orders (
  session_id,
  question_position
);

CREATE INDEX IF NOT EXISTS idx_exam_option_orders_session
ON public.exam_option_orders (
  session_id,
  question_id,
  option_position
);


-- ============================================================
-- 2. FUNCTION MEMBUAT URUTAN SOAL PESERTA
-- ============================================================

CREATE OR REPLACE FUNCTION public.generate_exam_question_order(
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

  v_mcq_count INTEGER;
  v_essay_count INTEGER;
  v_total_count INTEGER;

BEGIN

  -- Ambil dan kunci sesi.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  -- Pastikan sesi belum dimulai.
  IF v_session.status::TEXT <> 'not_started' THEN
    RAISE EXCEPTION
      'Urutan soal hanya dapat dibuat sebelum asesmen dimulai.';
  END IF;

  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = v_session.exam_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data asesmen tidak ditemukan.';
  END IF;

  IF v_exam.status::TEXT NOT IN ('published', 'ongoing') THEN
    RAISE EXCEPTION
      'Asesmen belum tersedia untuk dikerjakan.';
  END IF;

  -- Pastikan peserta memiliki penugasan aktif.
  IF NOT EXISTS (
    SELECT 1
    FROM public.exam_assignments ea
    JOIN public.students s
      ON s.id = ea.student_id
    WHERE ea.exam_id = v_exam.id
      AND ea.student_id = v_session.student_id
      AND ea.is_eligible = TRUE
      AND s.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Peserta tidak memiliki akses asesmen.';
  END IF;

  -- Jika urutan sudah tersedia, jangan buat ulang.
  IF EXISTS (
    SELECT 1
    FROM public.exam_question_orders
    WHERE session_id = p_session_id
  ) THEN
    RAISE EXCEPTION 'Urutan soal sudah pernah dibuat.';
  END IF;

  -- Hitung jumlah soal pilihan ganda.
  v_mcq_count := COALESCE(v_exam.max_mcq_questions, 0);

  -- Hitung jumlah soal esai.
  v_essay_count := COALESCE(v_exam.max_essay_questions, 0);

  IF v_mcq_count < 0 OR v_essay_count < 0 THEN
    RAISE EXCEPTION 'Jumlah soal tidak valid.';
  END IF;

  -- Pastikan jumlah soal tersedia.
  IF (
    SELECT COUNT(*)
    FROM public.questions q
    WHERE q.subject_id = v_exam.subject_id
      AND q.is_active = TRUE
      AND q.question_type::TEXT = 'multiple_choice'
  ) < v_mcq_count THEN
    RAISE EXCEPTION
      'Jumlah soal pilihan ganda tidak mencukupi.';
  END IF;

  IF (
    SELECT COUNT(*)
    FROM public.questions q
    WHERE q.subject_id = v_exam.subject_id
      AND q.is_active = TRUE
      AND q.question_type::TEXT = 'essay'
  ) < v_essay_count THEN
    RAISE EXCEPTION
      'Jumlah soal esai tidak mencukupi.';
  END IF;

  -- Pastikan setiap soal pilihan ganda mempunyai
  -- minimal dua pilihan dan tepat satu jawaban benar.
  IF EXISTS (
    SELECT 1
    FROM public.questions q
    WHERE q.subject_id = v_exam.subject_id
      AND q.is_active = TRUE
      AND q.question_type::TEXT = 'multiple_choice'
      AND (
        SELECT COUNT(*)
        FROM public.question_options qo
        WHERE qo.question_id = q.id
      ) < 2
  ) THEN
    RAISE EXCEPTION
      'Terdapat soal pilihan ganda dengan pilihan kurang dari dua.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.questions q
    WHERE q.subject_id = v_exam.subject_id
      AND q.is_active = TRUE
      AND q.question_type::TEXT = 'multiple_choice'
      AND (
        SELECT COUNT(*)
        FROM public.question_options qo
        WHERE qo.question_id = q.id
          AND qo.is_correct = TRUE
      ) <> 1
  ) THEN
    RAISE EXCEPTION
      'Setiap soal pilihan ganda harus memiliki tepat satu jawaban benar.';
  END IF;

  -- Pilih dan simpan soal pilihan ganda.
  INSERT INTO public.exam_question_orders (
    session_id,
    question_id,
    question_position,
    created_at
  )
  SELECT
    p_session_id,
    selected.id,
    ROW_NUMBER() OVER (
      ORDER BY
        CASE
          WHEN v_exam.shuffle_questions THEN RANDOM()
          ELSE selected.created_at
        END,
        selected.id
    )::INTEGER,
    NOW()
  FROM (
    SELECT q.id, q.created_at
    FROM public.questions q
    WHERE q.subject_id = v_exam.subject_id
      AND q.is_active = TRUE
      AND q.question_type::TEXT = 'multiple_choice'
    ORDER BY
      CASE
        WHEN v_exam.shuffle_questions THEN RANDOM()
        ELSE q.created_at
      END,
      q.id
    LIMIT v_mcq_count
  ) selected;

  -- Pilih dan simpan soal esai.
  INSERT INTO public.exam_question_orders (
    session_id,
    question_id,
    question_position,
    created_at
  )
  SELECT
    p_session_id,
    selected.id,
    v_mcq_count + ROW_NUMBER() OVER (
      ORDER BY
        CASE
          WHEN v_exam.shuffle_questions THEN RANDOM()
          ELSE selected.created_at
        END,
        selected.id
    )::INTEGER,
    NOW()
  FROM (
    SELECT q.id, q.created_at
    FROM public.questions q
    WHERE q.subject_id = v_exam.subject_id
      AND q.is_active = TRUE
      AND q.question_type::TEXT = 'essay'
    ORDER BY
      CASE
        WHEN v_exam.shuffle_questions THEN RANDOM()
        ELSE q.created_at
      END,
      q.id
    LIMIT v_essay_count
  ) selected;

  -- Buat urutan pilihan jawaban per peserta.
  INSERT INTO public.exam_option_orders (
    session_id,
    question_id,
    option_id,
    option_position,
    created_at
  )
  SELECT
    p_session_id,
    selected.question_id,
    selected.option_id,
    ROW_NUMBER() OVER (
      PARTITION BY selected.question_id
      ORDER BY
        CASE
          WHEN v_exam.shuffle_options THEN RANDOM()
          ELSE selected.sort_order::DOUBLE PRECISION
        END,
        selected.option_id
    )::INTEGER,
    NOW()
  FROM (
    SELECT
      eqo.question_id,
      qo.id AS option_id,
      qo.sort_order
    FROM public.exam_question_orders eqo
    JOIN public.question_options qo
      ON qo.question_id = eqo.question_id
    WHERE eqo.session_id = p_session_id
  ) selected;

  SELECT COUNT(*)
  INTO v_total_count
  FROM public.exam_question_orders
  WHERE session_id = p_session_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'session_id', p_session_id,
    'multiple_choice', v_mcq_count,
    'essay', v_essay_count,
    'total_questions', v_total_count
  );

END;
$$;


-- ============================================================
-- 3. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.generate_exam_question_order(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.generate_exam_question_order(UUID)
TO service_role;


-- ============================================================
-- 4. VIEW URUTAN SOAL PESERTA
-- ============================================================
-- View ini tidak menampilkan is_correct.
-- Kunci jawaban hanya boleh diakses backend penilaian.

CREATE OR REPLACE VIEW public.v_exam_participant_questions
WITH (security_invoker = true)
AS
SELECT
  eqo.session_id,
  eqo.question_position,
  q.id AS question_id,
  q.question_type,
  q.question_text,
  q.question_media,
  q.points,

  eoo.option_id,
  eoo.option_position,
  qo.option_label,
  qo.option_text,
  qo.option_media

FROM public.exam_question_orders eqo

JOIN public.questions q
  ON q.id = eqo.question_id

LEFT JOIN public.exam_option_orders eoo
  ON eoo.session_id = eqo.session_id
  AND eoo.question_id = eqo.question_id

LEFT JOIN public.question_options qo
  ON qo.id = eoo.option_id;

REVOKE ALL ON public.v_exam_participant_questions
FROM PUBLIC, anon;

GRANT SELECT ON public.v_exam_participant_questions
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
