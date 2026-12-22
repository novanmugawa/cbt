-- ============================================================
-- 085_SEMESTER_TRANSITION
-- Safely switches the active academic period without deleting
-- exams, sessions, answers, grades, or violation history.
-- ============================================================

-- The application supports exactly one active academic period.
CREATE UNIQUE INDEX IF NOT EXISTS academic_years_one_active_idx
  ON public.academic_years ((is_active))
  WHERE is_active IS TRUE;

CREATE OR REPLACE FUNCTION public.admin_switch_academic_period(
  p_name TEXT,
  p_semester TEXT,
  p_starts_on DATE DEFAULT NULL,
  p_ends_on DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id UUID;
  v_actor_role TEXT;
  v_current public.academic_years%ROWTYPE;
  v_target public.academic_years%ROWTYPE;
  v_running_sessions INTEGER := 0;
  v_target_exam_count INTEGER := 0;
BEGIN
  v_actor_id := auth.uid();

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid.'
      USING ERRCODE = '42501';
  END IF;

  SELECT role::TEXT
  INTO v_actor_role
  FROM public.profiles
  WHERE id = v_actor_id
    AND is_active IS TRUE;

  IF v_actor_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Hanya administrator aktif yang dapat memindahkan semester.'
      USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 4 AND 20
     OR p_semester IS NULL
     OR btrim(p_semester) NOT IN ('Ganjil', 'Genap') THEN
    RAISE EXCEPTION 'Tahun pelajaran atau semester tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  IF p_starts_on IS NOT NULL AND p_ends_on IS NOT NULL
     AND p_ends_on < p_starts_on THEN
    RAISE EXCEPTION 'Tanggal akhir tidak boleh mendahului tanggal awal.'
      USING ERRCODE = '22023';
  END IF;

  -- Serialize all period switches, including concurrent admin requests.
  PERFORM pg_advisory_xact_lock(8502026);

  SELECT *
  INTO v_current
  FROM public.academic_years
  WHERE is_active IS TRUE
  FOR UPDATE;

  IF FOUND AND v_current.name = btrim(p_name)
     AND v_current.semester = btrim(p_semester) THEN
    RAISE EXCEPTION 'Semester tersebut sudah menjadi semester aktif.'
      USING ERRCODE = '22023';
  END IF;

  IF FOUND THEN
    SELECT COUNT(*)::INTEGER
    INTO v_running_sessions
    FROM public.exam_sessions AS s
    JOIN public.exams AS e ON e.id = s.exam_id
    WHERE e.academic_year_id = v_current.id
      AND s.status::TEXT = 'started';

    IF v_running_sessions > 0 THEN
      RAISE EXCEPTION 'Perpindahan ditolak. Masih ada % sesi ujian yang berlangsung pada semester aktif.',
        v_running_sessions
        USING ERRCODE = '55000';
    END IF;
  END IF;

  SELECT *
  INTO v_target
  FROM public.academic_years
  WHERE name = btrim(p_name)
    AND semester = btrim(p_semester)
  FOR UPDATE;

  IF FOUND THEN
    SELECT COUNT(*)::INTEGER
    INTO v_target_exam_count
    FROM public.exams
    WHERE academic_year_id = v_target.id;

    IF v_target_exam_count > 0 THEN
      RAISE EXCEPTION 'Periode tujuan sudah memiliki % ujian. Demi menjaga arsip, periode lama tidak dapat diaktifkan ulang melalui perpindahan semester.',
        v_target_exam_count
        USING ERRCODE = '55000';
    END IF;

    UPDATE public.academic_years
    SET
      starts_on = COALESCE(p_starts_on, starts_on),
      ends_on = COALESCE(p_ends_on, ends_on),
      is_active = TRUE
    WHERE id = v_target.id
    RETURNING * INTO v_target;
  ELSE
    INSERT INTO public.academic_years (
      name, semester, starts_on, ends_on, is_active
    )
    VALUES (
      btrim(p_name), btrim(p_semester), p_starts_on, p_ends_on, TRUE
    )
    RETURNING * INTO v_target;
  END IF;

  IF v_current.id IS NOT NULL THEN
    UPDATE public.academic_years
    SET is_active = FALSE
    WHERE id = v_current.id;
  END IF;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_table, entity_id, details
  )
  VALUES (
    v_actor_id,
    'switch_academic_period',
    'academic_years',
    v_target.id::TEXT,
    jsonb_build_object(
      'previous_period_id', v_current.id,
      'previous_name', v_current.name,
      'previous_semester', v_current.semester,
      'new_period_id', v_target.id,
      'new_name', v_target.name,
      'new_semester', v_target.semester,
      'previous_exam_count', CASE
        WHEN v_current.id IS NULL THEN 0
        ELSE (SELECT COUNT(*) FROM public.exams WHERE academic_year_id = v_current.id)
      END,
      'running_sessions_checked', v_running_sessions
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'previous_period_id', v_current.id,
    'active_period', jsonb_build_object(
      'id', v_target.id,
      'name', v_target.name,
      'semester', v_target.semester,
      'is_active', v_target.is_active
    ),
    'previous_exam_count', CASE
      WHEN v_current.id IS NULL THEN 0
      ELSE (SELECT COUNT(*) FROM public.exams WHERE academic_year_id = v_current.id)
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_switch_academic_period(TEXT, TEXT, DATE, DATE)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_switch_academic_period(TEXT, TEXT, DATE, DATE)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_switch_academic_period(TEXT, TEXT, DATE, DATE) IS
'Admin-only semester transition. Preserves all historical exam data, blocks while old-period sessions are running, and writes an audit log.';

-- ============================================================
-- END 085
-- ============================================================
