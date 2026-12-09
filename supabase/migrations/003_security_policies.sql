
-- ============================================================
-- 003_SECURITY_POLICIES.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- Tujuan: memperketat akses data berdasarkan peran pengguna.
--
-- Peran:
--   admin   : pengelolaan penuh
--   teacher : akses sesuai mata pelajaran yang diampu
--   proctor : pemantauan peserta di ruang yang ditugaskan
--   student : akses data asesmen miliknya sendiri
--
-- Catatan:
--   Jalankan setelah migration 001 dan 002 selesai diaudit.
--   Jangan jalankan berulang kali sebelum seluruh migration
--   diperiksa dan database siap digunakan.
-- ============================================================


-- ============================================================
-- 1. FUNGSI PEMERIKSAAN HAK AKSES
-- SECURITY DEFINER digunakan agar pemeriksaan relasi tidak
-- terhalang RLS pada tabel yang sedang diperiksa.
-- ============================================================

CREATE OR REPLACE FUNCTION public.can_access_subject(
  target_subject_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.current_user_role() = 'admin'::public.user_role
    OR (
      public.current_user_role() = 'teacher'::public.user_role
      AND EXISTS (
        SELECT 1
        FROM public.teacher_subjects ts
        WHERE ts.teacher_profile_id = auth.uid()
          AND ts.subject_id = target_subject_id
      )
    );
$$;


CREATE OR REPLACE FUNCTION public.can_access_student(
  target_student_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.current_user_role() = 'admin'::public.user_role
    OR EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = target_student_id
        AND s.profile_id = auth.uid()
    )
    OR (
      public.current_user_role() = 'proctor'::public.user_role
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.room_proctors rp
          ON rp.room_id = s.room_id
        WHERE s.id = target_student_id
          AND rp.proctor_profile_id = auth.uid()
      )
    );
$$;


CREATE OR REPLACE FUNCTION public.can_access_exam(
  target_exam_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.current_user_role() = 'admin'::public.user_role

    OR (
      public.current_user_role() = 'teacher'::public.user_role
      AND EXISTS (
        SELECT 1
        FROM public.exams e
        JOIN public.teacher_subjects ts
          ON ts.subject_id = e.subject_id
        WHERE e.id = target_exam_id
          AND ts.teacher_profile_id = auth.uid()
      )
    )

    OR (
      public.current_user_role() = 'proctor'::public.user_role
      AND (
        EXISTS (
          SELECT 1
          FROM public.exam_assignments ea
          JOIN public.students s
            ON s.id = ea.student_id
          JOIN public.room_proctors rp
            ON rp.room_id = s.room_id
          WHERE ea.exam_id = target_exam_id
            AND rp.proctor_profile_id = auth.uid()
        )
        OR EXISTS (
          SELECT 1
          FROM public.exam_sessions es
          JOIN public.students s
            ON s.id = es.student_id
          JOIN public.room_proctors rp
            ON rp.room_id = s.room_id
          WHERE es.exam_id = target_exam_id
            AND rp.proctor_profile_id = auth.uid()
        )
      )
    );
$$;


CREATE OR REPLACE FUNCTION public.can_access_session(
  target_session_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.current_user_role() = 'admin'::public.user_role

    OR EXISTS (
      SELECT 1
      FROM public.exam_sessions es
      WHERE es.id = target_session_id
        AND EXISTS (
          SELECT 1
          FROM public.students s
          WHERE s.id = es.student_id
            AND s.profile_id = auth.uid()
        )
    )

    OR (
      public.current_user_role() = 'teacher'::public.user_role
      AND EXISTS (
        SELECT 1
        FROM public.exam_sessions es
        JOIN public.exams e
          ON e.id = es.exam_id
        JOIN public.teacher_subjects ts
          ON ts.subject_id = e.subject_id
        WHERE es.id = target_session_id
          AND ts.teacher_profile_id = auth.uid()
      )
    )

    OR (
      public.current_user_role() = 'proctor'::public.user_role
      AND EXISTS (
        SELECT 1
        FROM public.exam_sessions es
        JOIN public.students s
          ON s.id = es.student_id
        JOIN public.room_proctors rp
          ON rp.room_id = s.room_id
        WHERE es.id = target_session_id
          AND rp.proctor_profile_id = auth.uid()
      )
    );
$$;


-- Batasi siapa yang boleh memanggil fungsi pemeriksaan akses.
REVOKE ALL ON FUNCTION public.can_access_subject(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_student(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_exam(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_session(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.can_access_subject(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_student(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_exam(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_session(UUID) TO authenticated;


-- ============================================================
-- 2. DATA PESERTA DIDIK
-- Siswa hanya dapat melihat datanya sendiri.
-- Proktor hanya dapat melihat peserta di ruang tugasnya.
-- Admin tetap memiliki akses melalui policy admin.
-- ============================================================

DROP POLICY IF EXISTS student_staff_read
ON public.students;

DROP POLICY IF EXISTS students_proctor_room_read
ON public.students;

CREATE POLICY students_proctor_room_read
ON public.students
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'proctor'::public.user_role
  AND public.can_access_student(id)
);


-- ============================================================
-- 3. DATA GURU
-- Guru dapat melihat data profil gurunya sendiri.
-- Admin dapat mengelola seluruh data guru.
-- ============================================================

DROP POLICY IF EXISTS teachers_self_read
ON public.teachers;

DROP POLICY IF EXISTS teachers_admin_manage
ON public.teachers;

CREATE POLICY teachers_self_read
ON public.teachers
FOR SELECT
TO authenticated
USING (
  profile_id = auth.uid()
  OR public.is_admin()
);

CREATE POLICY teachers_admin_manage
ON public.teachers
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());


-- ============================================================
-- 4. BANK SOAL
-- Guru hanya dapat membaca soal dari mata pelajaran yang
-- diampunya. Proktor tidak diberi akses ke bank soal.
-- ============================================================

DROP POLICY IF EXISTS questions_staff_read
ON public.questions;

DROP POLICY IF EXISTS questions_teacher_subject_read
ON public.questions;

CREATE POLICY questions_teacher_subject_read
ON public.questions
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'teacher'::public.user_role
  AND public.can_access_subject(subject_id)
);


DROP POLICY IF EXISTS question_options_staff_read
ON public.question_options;

DROP POLICY IF EXISTS question_options_teacher_subject_read
ON public.question_options;

CREATE POLICY question_options_teacher_subject_read
ON public.question_options
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'teacher'::public.user_role
  AND EXISTS (
    SELECT 1
    FROM public.questions q
    WHERE q.id = question_options.question_id
      AND public.can_access_subject(q.subject_id)
  )
);


-- ============================================================
-- 5. DATA ASESMEN
-- Guru hanya dapat membaca asesmen untuk mata pelajaran
-- yang diampunya.
-- Proktor hanya dapat membaca asesmen yang memiliki peserta
-- di ruang yang ditugaskan kepadanya.
-- ============================================================

DROP POLICY IF EXISTS exams_staff_read
ON public.exams;

DROP POLICY IF EXISTS exams_teacher_subject_read
ON public.exams;

DROP POLICY IF EXISTS exams_proctor_room_read
ON public.exams;

CREATE POLICY exams_teacher_subject_read
ON public.exams
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'teacher'::public.user_role
  AND public.can_access_exam(id)
);

CREATE POLICY exams_proctor_room_read
ON public.exams
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'proctor'::public.user_role
  AND public.can_access_exam(id)
);


-- ============================================================
-- 6. PENUGASAN ASESMEN
-- Peserta melihat penugasannya sendiri.
-- Guru dan proktor hanya melihat penugasan yang menjadi
-- kewenangannya.
-- ============================================================

DROP POLICY IF EXISTS assignment_staff_read
ON public.exam_assignments;

DROP POLICY IF EXISTS assignment_teacher_read
ON public.exam_assignments;

DROP POLICY IF EXISTS assignment_proctor_read
ON public.exam_assignments;

CREATE POLICY assignment_teacher_read
ON public.exam_assignments
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'teacher'::public.user_role
  AND public.can_access_exam(exam_id)
);

CREATE POLICY assignment_proctor_read
ON public.exam_assignments
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'proctor'::public.user_role
  AND public.can_access_student(student_id)
);


-- ============================================================
-- 7. SESI ASESMEN
-- Guru dapat melihat sesi pada mata pelajaran yang diampu.
-- Proktor dapat melihat sesi peserta di ruang tugasnya.
-- Peserta tetap hanya dapat melihat sesi miliknya sendiri.
-- ============================================================

DROP POLICY IF EXISTS session_staff_read
ON public.exam_sessions;

DROP POLICY IF EXISTS session_teacher_read
ON public.exam_sessions;

DROP POLICY IF EXISTS session_proctor_read
ON public.exam_sessions;

CREATE POLICY session_teacher_read
ON public.exam_sessions
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'teacher'::public.user_role
  AND public.can_access_session(id)
);

CREATE POLICY session_proctor_read
ON public.exam_sessions
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'proctor'::public.user_role
  AND public.can_access_session(id)
);


-- ============================================================
-- 8. URUTAN SOAL DAN PILIHAN
-- Akses mengikuti hak akses sesi asesmen.
-- ============================================================

DROP POLICY IF EXISTS question_order_staff_read
ON public.exam_question_orders;

DROP POLICY IF EXISTS question_order_session_read
ON public.exam_question_orders;

CREATE POLICY question_order_session_read
ON public.exam_question_orders
FOR SELECT
TO authenticated
USING (
  public.can_access_session(session_id)
);


DROP POLICY IF EXISTS option_order_staff_read
ON public.exam_option_orders;

DROP POLICY IF EXISTS option_order_session_read
ON public.exam_option_orders;

CREATE POLICY option_order_session_read
ON public.exam_option_orders
FOR SELECT
TO authenticated
USING (
  public.can_access_session(session_id)
);


-- ============================================================
-- 9. JAWABAN PESERTA
-- Peserta dapat membaca jawabannya sendiri.
-- Guru hanya dapat membaca jawaban pada mata pelajaran
-- yang diampunya.
-- Proktor tidak dapat membaca isi jawaban peserta.
-- ============================================================

DROP POLICY IF EXISTS answer_staff_read
ON public.exam_answers;

DROP POLICY IF EXISTS answer_teacher_read
ON public.exam_answers;

CREATE POLICY answer_teacher_read
ON public.exam_answers
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'teacher'::public.user_role
  AND public.can_access_session(session_id)
);


-- ============================================================
-- 10. HASIL ASESMEN
-- Peserta dapat membaca hasil miliknya sendiri.
-- Guru hanya dapat membaca hasil pada mata pelajaran
-- yang diampunya.
-- ============================================================

DROP POLICY IF EXISTS result_staff_read
ON public.exam_results;

DROP POLICY IF EXISTS result_teacher_read
ON public.exam_results;

CREATE POLICY result_teacher_read
ON public.exam_results
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'teacher'::public.user_role
  AND public.can_access_session(session_id)
);


-- ============================================================
-- 11. CATATAN PELANGGARAN
-- Admin dapat membaca seluruh catatan melalui policy admin
-- yang sudah ada jika tersedia.
-- Proktor hanya dapat membaca catatan sesi di ruang tugasnya.
-- Peserta dapat membaca catatan milik sesinya sendiri jika
-- policy peserta pada migration 001 mengizinkannya.
-- ============================================================

DROP POLICY IF EXISTS violation_staff_read
ON public.exam_violations;

DROP POLICY IF EXISTS violation_proctor_read
ON public.exam_violations;

CREATE POLICY violation_proctor_read
ON public.exam_violations
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'proctor'::public.user_role
  AND public.can_access_session(session_id)
);

CREATE POLICY violation_admin_read
ON public.exam_violations
FOR SELECT
TO authenticated
USING (public.is_admin());


-- ============================================================
-- 12. HEARTBEAT / STATUS KONEKSI
-- Admin dan proktor dapat membaca status koneksi.
-- Proktor dibatasi pada sesi di ruang tugasnya.
-- ============================================================

DROP POLICY IF EXISTS heartbeat_staff_read
ON public.session_heartbeats;

DROP POLICY IF EXISTS heartbeat_admin_read
ON public.session_heartbeats;

DROP POLICY IF EXISTS heartbeat_proctor_read
ON public.session_heartbeats;

CREATE POLICY heartbeat_admin_read
ON public.session_heartbeats
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY heartbeat_proctor_read
ON public.session_heartbeats
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'proctor'::public.user_role
  AND public.can_access_session(session_id)
);


-- ============================================================
-- 13. PEMBATASAN AKSES TULIS DARI BROWSER
--
-- Semua operasi INSERT, UPDATE, DELETE, dan perubahan struktur
-- data harus dilakukan melalui Edge Functions yang memvalidasi
-- peran pengguna dan menggunakan service_role.
--
-- Admin tetap dapat mengelola data melalui panel admin karena
-- panel tersebut akan memanggil Edge Functions.
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;

GRANT SELECT
ON ALL TABLES IN SCHEMA public
TO authenticated;


-- ============================================================
-- SELESAI
-- Migration ini belum dijalankan ke database.
-- Audit kembali seluruh nama tabel, kolom, dan policy pada
-- migration 001 sebelum menerapkannya di Supabase.
-- ============================================================
