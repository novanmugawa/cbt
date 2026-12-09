-- ============================================================
-- 081_ADMIN_STUDENT_ATOMIC_RPCS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Perubahan data siswa dan audit log dalam satu transaksi.
-- Hanya dipanggil oleh Edge Function menggunakan service_role.
-- Migration ini belum diterapkan ke database Supabase.
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_update_student_atomic(
  p_student_id UUID,
  p_full_name TEXT,
  p_class_id UUID,
  p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_student public.students%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_actor public.profiles%ROWTYPE;
  v_class_id UUID;
  v_old_full_name TEXT;
  v_old_class_id UUID;
BEGIN
  IF p_student_id IS NULL OR p_actor_profile_id IS NULL
     OR p_class_id IS NULL OR NULLIF(BTRIM(p_full_name), '') IS NULL
     OR LENGTH(BTRIM(p_full_name)) > 150 THEN
    RAISE EXCEPTION 'Data perubahan siswa tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = p_actor_profile_id
  FOR SHARE;

  IF NOT FOUND OR v_actor.role::TEXT <> 'admin' OR NOT v_actor.is_active THEN
    RAISE EXCEPTION 'Admin tidak aktif atau tidak berwenang.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data siswa tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_student.profile_id
  FOR UPDATE;

  IF NOT FOUND OR v_profile.role::TEXT <> 'student' THEN
    RAISE EXCEPTION 'Profil siswa tidak ditemukan atau tidak valid.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT id INTO v_class_id
  FROM public.classes
  WHERE id = p_class_id AND is_active = TRUE
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kelas tidak ditemukan atau tidak aktif.'
      USING ERRCODE = '22023';
  END IF;

  v_old_full_name := v_profile.full_name;
  v_old_class_id := v_student.class_id;

  UPDATE public.students
  SET class_id = p_class_id
  WHERE id = p_student_id
  RETURNING * INTO v_student;

  UPDATE public.profiles
  SET full_name = BTRIM(p_full_name)
  WHERE id = v_student.profile_id
  RETURNING * INTO v_profile;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_table, entity_id, details
  )
  VALUES (
    p_actor_profile_id,
    'update_student',
    'students',
    p_student_id,
    jsonb_build_object(
      'student_number', v_student.student_number,
      'old_full_name', v_old_full_name,
      'new_full_name', v_profile.full_name,
      'old_class_id', v_old_class_id,
      'new_class_id', v_student.class_id
    )
  );

  RETURN to_jsonb(v_student);
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_set_student_status_atomic(
  p_student_id UUID,
  p_is_active BOOLEAN,
  p_actor_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_student public.students%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_actor public.profiles%ROWTYPE;
  v_old_is_active BOOLEAN;
BEGIN
  IF p_student_id IS NULL OR p_actor_profile_id IS NULL
     OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'Parameter perubahan status tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = p_actor_profile_id
  FOR SHARE;

  IF NOT FOUND OR v_actor.role::TEXT <> 'admin' OR NOT v_actor.is_active THEN
    RAISE EXCEPTION 'Admin tidak aktif atau tidak berwenang.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data siswa tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_student.profile_id
  FOR UPDATE;

  IF NOT FOUND OR v_profile.role::TEXT <> 'student' THEN
    RAISE EXCEPTION 'Profil siswa tidak ditemukan atau tidak valid.'
      USING ERRCODE = 'P0002';
  END IF;

  v_old_is_active := v_student.is_active;

  UPDATE public.students
  SET is_active = p_is_active
  WHERE id = p_student_id
  RETURNING * INTO v_student;

  UPDATE public.profiles
  SET is_active = p_is_active
  WHERE id = v_student.profile_id
  RETURNING * INTO v_profile;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_table, entity_id, details
  )
  VALUES (
    p_actor_profile_id,
    'change_student_status',
    'students',
    p_student_id,
    jsonb_build_object(
      'old_is_active', v_old_is_active,
      'new_is_active', p_is_active
    )
  );

  RETURN to_jsonb(v_student);
END;
$$;


-- Fungsi bersifat SECURITY DEFINER; batasi pemanggilan secara eksplisit.
REVOKE ALL ON FUNCTION
  public.admin_update_student_atomic(UUID, TEXT, UUID, UUID)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  public.admin_set_student_status_atomic(UUID, BOOLEAN, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.admin_update_student_atomic(UUID, TEXT, UUID, UUID)
TO service_role;

GRANT EXECUTE ON FUNCTION
  public.admin_set_student_status_atomic(UUID, BOOLEAN, UUID)
TO service_role;

-- ============================================================
-- SELESAI
-- ============================================================
