
-- ============================================================
-- 019_EXAM_PARTICIPANT_ASSIGNMENT.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fitur:
-- 1. Penugasan peserta berdasarkan kelas.
-- 2. Penugasan peserta secara individual.
-- 3. Mencegah penugasan ganda.
-- 4. Mengaktifkan / menonaktifkan kelayakan peserta.
-- 5. Mencatat aktivitas penugasan.
--
-- Catatan:
-- Fungsi ini hanya dipanggil dari backend tepercaya.
-- ============================================================


-- ============================================================
-- 1. INDEX PENUGASAN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_assignments_exam_student
ON public.exam_assignments (exam_id, student_id);

CREATE INDEX IF NOT EXISTS idx_students_class_active
ON public.students (class_id, is_active);

CREATE INDEX IF NOT EXISTS idx_exam_assignments_eligible
ON public.exam_assignments (exam_id, is_eligible);


-- ============================================================
-- 2. FUNCTION PENUGASAN BERDASARKAN KELAS
-- ============================================================

CREATE OR REPLACE FUNCTION public.assign_exam_to_class(
  p_exam_id UUID,
  p_class_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exam_status TEXT;
  v_assigned_count INTEGER := 0;
BEGIN

  -- Validasi peran admin.
  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Hanya admin yang dapat menugaskan peserta.';
  END IF;

  -- Kunci asesmen agar status tidak berubah selama proses.
  SELECT status::TEXT
  INTO v_exam_status
  FROM public.exams
  WHERE id = p_exam_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asesmen tidak ditemukan.';
  END IF;

  IF v_exam_status <> 'draft' THEN
    RAISE EXCEPTION
      'Penugasan kelas hanya dapat dilakukan saat asesmen berstatus draft.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.classes
    WHERE id = p_class_id
      AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Kelas tidak ditemukan atau tidak aktif.';
  END IF;

  -- Tambahkan peserta aktif dari kelas tersebut.
  INSERT INTO public.exam_assignments (
    exam_id,
    student_id,
    is_eligible,
    assigned_at
  )
  SELECT
    p_exam_id,
    s.id,
    TRUE,
    NOW()
  FROM public.students s
  WHERE s.class_id = p_class_id
    AND s.is_active = TRUE
  ON CONFLICT (exam_id, student_id)
  DO UPDATE SET
    is_eligible = TRUE;

  GET DIAGNOSTICS v_assigned_count = ROW_COUNT;

  -- Catat aktivitas.
  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  VALUES (
    auth.uid(),
    'ASSIGN_EXAM_TO_CLASS',
    'exam_assignments',
    p_exam_id,
    jsonb_build_object(
      'class_id', p_class_id,
      'affected_rows', v_assigned_count
    ),
    NOW()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'exam_id', p_exam_id,
    'class_id', p_class_id,
    'affected_rows', v_assigned_count
  );

END;
$$;


-- ============================================================
-- 3. FUNCTION PENUGASAN PESERTA INDIVIDUAL
-- ============================================================

CREATE OR REPLACE FUNCTION public.assign_exam_to_student(
  p_exam_id UUID,
  p_student_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exam_status TEXT;
BEGIN

  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Hanya admin yang dapat menugaskan peserta.';
  END IF;

  SELECT status::TEXT
  INTO v_exam_status
  FROM public.exams
  WHERE id = p_exam_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asesmen tidak ditemukan.';
  END IF;

  IF v_exam_status <> 'draft' THEN
    RAISE EXCEPTION
      'Penugasan hanya dapat dilakukan saat asesmen berstatus draft.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.students
    WHERE id = p_student_id
      AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Peserta tidak ditemukan atau tidak aktif.';
  END IF;

  INSERT INTO public.exam_assignments (
    exam_id,
    student_id,
    is_eligible,
    assigned_at
  )
  VALUES (
    p_exam_id,
    p_student_id,
    TRUE,
    NOW()
  )
  ON CONFLICT (exam_id, student_id)
  DO UPDATE SET
    is_eligible = TRUE;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  VALUES (
    auth.uid(),
    'ASSIGN_EXAM_TO_STUDENT',
    'exam_assignments',
    p_exam_id,
    jsonb_build_object(
      'student_id', p_student_id
    ),
    NOW()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'exam_id', p_exam_id,
    'student_id', p_student_id
  );

END;
$$;


-- ============================================================
-- 4. FUNCTION MENCABUT KELAYAKAN PESERTA
-- ============================================================

CREATE OR REPLACE FUNCTION public.remove_exam_assignment(
  p_exam_id UUID,
  p_student_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exam_status TEXT;
BEGIN

  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Hanya admin yang dapat mengubah penugasan.';
  END IF;

  SELECT status::TEXT
  INTO v_exam_status
  FROM public.exams
  WHERE id = p_exam_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asesmen tidak ditemukan.';
  END IF;

  IF v_exam_status <> 'draft' THEN
    RAISE EXCEPTION
      'Penugasan tidak dapat diubah setelah asesmen dipublikasikan.';
  END IF;

  UPDATE public.exam_assignments
  SET is_eligible = FALSE
  WHERE exam_id = p_exam_id
    AND student_id = p_student_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Penugasan peserta tidak ditemukan.';
  END IF;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  VALUES (
    auth.uid(),
    'REMOVE_EXAM_ASSIGNMENT',
    'exam_assignments',
    p_exam_id,
    jsonb_build_object(
      'student_id', p_student_id
    ),
    NOW()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'exam_id', p_exam_id,
    'student_id', p_student_id,
    'is_eligible', FALSE
  );

END;
$$;


-- ============================================================
-- 5. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.assign_exam_to_class(UUID, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.assign_exam_to_student(UUID, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.remove_exam_assignment(UUID, UUID)
FROM PUBLIC, anon, authenticated;

-- Panggilan hanya melalui backend tepercaya.
GRANT EXECUTE ON FUNCTION
public.assign_exam_to_class(UUID, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.assign_exam_to_student(UUID, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.remove_exam_assignment(UUID, UUID)
TO service_role;


-- ============================================================
-- 6. VIEW RINGKASAN PENUGASAN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_assignment_summary
WITH (security_invoker = true)
AS
SELECT
  e.id AS exam_id,
  e.title AS exam_title,
  e.status::TEXT AS exam_status,

  COUNT(ea.id) FILTER (
    WHERE ea.is_eligible = TRUE
  ) AS eligible_participants,

  COUNT(ea.id) FILTER (
    WHERE ea.is_eligible = FALSE
  ) AS inactive_assignments,

  COUNT(DISTINCT s.class_id) FILTER (
    WHERE ea.is_eligible = TRUE
  ) AS assigned_classes

FROM public.exams e

LEFT JOIN public.exam_assignments ea
  ON ea.exam_id = e.id

LEFT JOIN public.students s
  ON s.id = ea.student_id

GROUP BY
  e.id,
  e.title,
  e.status;


REVOKE ALL ON public.v_exam_assignment_summary
FROM PUBLIC, anon;

GRANT SELECT ON public.v_exam_assignment_summary
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
