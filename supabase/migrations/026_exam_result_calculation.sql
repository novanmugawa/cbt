
-- ============================================================
-- 026_EXAM_RESULT_CALCULATION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Menghitung ulang nilai hasil asesmen.
-- ============================================================


-- ============================================================
-- 1. INDEX PENDUKUNG PERHITUNGAN NILAI
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_answers_session_grading
ON public.exam_answers (
  session_id,
  graded_at
);

CREATE INDEX IF NOT EXISTS idx_exam_questions_exam_session
ON public.exam_question_orders (
  session_id,
  question_id
);


-- ============================================================
-- 2. FUNCTION MENGHITUNG ULANG NILAI
-- ============================================================

CREATE OR REPLACE FUNCTION public.recalculate_exam_result(
  p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;

  v_mcq_score NUMERIC(12,2) := 0;
  v_essay_score NUMERIC(12,2) := 0;
  v_max_score NUMERIC(12,2) := 0;
  v_mcq_max_score NUMERIC(12,2) := 0;
  v_essay_max_score NUMERIC(12,2) := 0;

  v_essay_total INTEGER := 0;
  v_essay_graded INTEGER := 0;

  v_total_score NUMERIC(12,2) := 0;
  v_is_graded BOOLEAN := FALSE;
  v_finalized_at TIMESTAMPTZ := NULL;

BEGIN

  -- Kunci sesi agar perhitungan tidak bertabrakan.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;


  -- ========================================================
  -- NILAI PILIHAN GANDA
  -- ========================================================

  SELECT
    COALESCE(SUM(
      CASE
        WHEN q.question_type::TEXT = 'multiple_choice'
          THEN COALESCE(a.awarded_points, 0)
        ELSE 0
      END
    ), 0),

    COALESCE(SUM(
      CASE
        WHEN q.question_type::TEXT = 'multiple_choice'
          THEN q.points
        ELSE 0
      END
    ), 0)

  INTO
    v_mcq_score,
    v_mcq_max_score

  FROM public.exam_question_orders eqo

  JOIN public.questions q
    ON q.id = eqo.question_id

  LEFT JOIN public.exam_answers a
    ON a.session_id = eqo.session_id
   AND a.question_id = eqo.question_id

  WHERE eqo.session_id = p_session_id;


  -- ========================================================
  -- NILAI ESAI
  -- ========================================================

  SELECT
    COALESCE(SUM(
      CASE
        WHEN q.question_type::TEXT = 'essay'
          THEN COALESCE(a.awarded_points, 0)
        ELSE 0
      END
    ), 0),

    COALESCE(SUM(
      CASE
        WHEN q.question_type::TEXT = 'essay'
          THEN q.points
        ELSE 0
      END
    ), 0),

    COUNT(*) FILTER (
      WHERE q.question_type::TEXT = 'essay'
    ),

    COUNT(*) FILTER (
      WHERE q.question_type::TEXT = 'essay'
        AND a.graded_at IS NOT NULL
    )

  INTO
    v_essay_score,
    v_essay_max_score,
    v_essay_total,
    v_essay_graded

  FROM public.exam_question_orders eqo

  JOIN public.questions q
    ON q.id = eqo.question_id

  LEFT JOIN public.exam_answers a
    ON a.session_id = eqo.session_id
   AND a.question_id = eqo.question_id

  WHERE eqo.session_id = p_session_id;


  v_max_score := v_mcq_max_score + v_essay_max_score;

  -- ========================================================
  -- TOTAL NILAI
  -- ========================================================

  v_total_score :=
    v_mcq_score + v_essay_score;


  -- ========================================================
  -- STATUS PENILAIAN ESAI
  -- ========================================================

  v_is_graded :=
    (v_essay_total = v_essay_graded);


  IF v_is_graded
     AND v_session.status::TEXT IN (
       'submitted',
       'auto_submitted'
     )
  THEN
    v_finalized_at := NOW();
  END IF;


  -- ========================================================
  -- SIMPAN HASIL
  -- ========================================================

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
    v_total_score,
    v_max_score,
    v_is_graded,
    v_finalized_at,
    NOW(),
    NOW()
  )

  ON CONFLICT (session_id)
  DO UPDATE SET

    mcq_score = EXCLUDED.mcq_score,
    essay_score = EXCLUDED.essay_score,
    total_score = EXCLUDED.total_score,
    max_score = EXCLUDED.max_score,
    essay_graded = EXCLUDED.essay_graded,

    finalized_at = CASE
      WHEN EXCLUDED.essay_graded = TRUE
        AND public.exam_results.finalized_at IS NULL
        THEN NOW()

      WHEN EXCLUDED.essay_graded = FALSE
        THEN NULL

      ELSE public.exam_results.finalized_at
    END,

    updated_at = NOW();


  RETURN jsonb_build_object(
    'success', TRUE,
    'session_id', p_session_id,
    'mcq_score', v_mcq_score,
    'essay_score', v_essay_score,
    'total_score', v_total_score,
    'max_score', v_max_score,
    'essay_total', v_essay_total,
    'essay_graded', v_essay_graded,
    'essay_complete', v_is_graded,
    'finalized_at', v_finalized_at
  );

END;
$$;


-- ============================================================
-- 3. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.recalculate_exam_result(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.recalculate_exam_result(UUID)
TO service_role;


-- ============================================================
-- SELESAI
-- ============================================================
