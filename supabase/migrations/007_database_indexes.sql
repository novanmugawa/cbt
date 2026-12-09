
-- ============================================================
-- 007_DATABASE_INDEXES.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- Mengoptimalkan query database untuk:
-- 1. Login peserta dan petugas.
-- 2. Pencarian peserta berdasarkan kelas.
-- 3. Pengambilan bank soal.
-- 4. Memulai asesmen.
-- 5. Autosave dan pengumpulan jawaban.
-- 6. Monitoring proktor.
-- 7. Penilaian dan rekap nilai.
-- 8. Audit aktivitas sistem.
--
-- Catatan:
-- CREATE INDEX CONCURRENTLY tidak digunakan karena migration
-- umumnya dijalankan dalam transaksi.
-- ============================================================


-- ============================================================
-- 1. PROFIL DAN AKUN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_profiles_role_active
ON public.profiles (role, is_active);

CREATE INDEX IF NOT EXISTS idx_profiles_username_lower
ON public.profiles (LOWER(username));


-- ============================================================
-- 2. DATA PESERTA
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_students_profile_id
ON public.students (profile_id);

CREATE INDEX IF NOT EXISTS idx_students_class_id
ON public.students (class_id);

CREATE INDEX IF NOT EXISTS idx_students_room_id
ON public.students (room_id);

CREATE INDEX IF NOT EXISTS idx_students_student_number
ON public.students (student_number);

CREATE INDEX IF NOT EXISTS idx_students_class_active
ON public.students (class_id, is_active);


-- ============================================================
-- 3. DATA GURU DAN MATA PELAJARAN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_teacher_subjects_teacher
ON public.teacher_subjects (teacher_profile_id);

CREATE INDEX IF NOT EXISTS idx_teacher_subjects_subject
ON public.teacher_subjects (subject_id);

CREATE INDEX IF NOT EXISTS idx_room_proctors_proctor
ON public.room_proctors (proctor_profile_id);

CREATE INDEX IF NOT EXISTS idx_room_proctors_room
ON public.room_proctors (room_id);


-- ============================================================
-- 4. BANK SOAL
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_questions_subject_active
ON public.questions (subject_id, is_active);

CREATE INDEX IF NOT EXISTS idx_questions_type_subject
ON public.questions (subject_id, question_type);

CREATE INDEX IF NOT EXISTS idx_question_options_question
ON public.question_options (question_id);

CREATE INDEX IF NOT EXISTS idx_question_options_sort
ON public.question_options (question_id, sort_order);


-- ============================================================
-- 5. DATA ASESMEN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exams_subject_status
ON public.exams (subject_id, status);

CREATE INDEX IF NOT EXISTS idx_exams_schedule
ON public.exams (starts_at, ends_at);

CREATE INDEX IF NOT EXISTS idx_exams_academic_year
ON public.exams (academic_year_id);


-- ============================================================
-- 6. PENUGASAN PESERTA
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_assignments_exam
ON public.exam_assignments (exam_id);

CREATE INDEX IF NOT EXISTS idx_exam_assignments_student
ON public.exam_assignments (student_id);

CREATE INDEX IF NOT EXISTS idx_exam_assignments_eligibility
ON public.exam_assignments (exam_id, is_eligible);


-- ============================================================
-- 7. SESI ASESMEN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_sessions_exam_status
ON public.exam_sessions (exam_id, status);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_student
ON public.exam_sessions (student_id);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_heartbeat
ON public.exam_sessions (last_heartbeat_at);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_locked
ON public.exam_sessions (status, locked_at);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_deadline
ON public.exam_sessions (deadline_at);


-- ============================================================
-- 8. URUTAN SOAL DAN PILIHAN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_question_orders_session
ON public.exam_question_orders (session_id);

CREATE INDEX IF NOT EXISTS idx_exam_question_orders_question
ON public.exam_question_orders (question_id);

CREATE INDEX IF NOT EXISTS idx_exam_option_orders_session
ON public.exam_option_orders (session_id);

CREATE INDEX IF NOT EXISTS idx_exam_option_orders_question
ON public.exam_option_orders (question_id);


-- ============================================================
-- 9. JAWABAN PESERTA
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_answers_session
ON public.exam_answers (session_id);

CREATE INDEX IF NOT EXISTS idx_exam_answers_question
ON public.exam_answers (question_id);

CREATE INDEX IF NOT EXISTS idx_exam_answers_grading
ON public.exam_answers (graded_by, graded_at);

CREATE INDEX IF NOT EXISTS idx_exam_answers_ungraded
ON public.exam_answers (session_id, graded_at)
WHERE graded_at IS NULL;


-- ============================================================
-- 10. HASIL ASESMEN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_results_session
ON public.exam_results (session_id);

CREATE INDEX IF NOT EXISTS idx_exam_results_essay_status
ON public.exam_results (essay_graded);

CREATE INDEX IF NOT EXISTS idx_exam_results_finalized
ON public.exam_results (finalized_at);


-- ============================================================
-- 11. PELANGGARAN ASESMEN
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_violations_session
ON public.exam_violations (session_id);

CREATE INDEX IF NOT EXISTS idx_exam_violations_type
ON public.exam_violations (violation_type);

CREATE INDEX IF NOT EXISTS idx_exam_violations_time
ON public.exam_violations (occurred_at DESC);


-- ============================================================
-- 12. HEARTBEAT
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_session_heartbeats_last_seen
ON public.session_heartbeats (last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_session_heartbeats_connection
ON public.session_heartbeats (connection_state, last_seen_at DESC);


-- ============================================================
-- 13. AUDIT LOG
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor
ON public.audit_logs (actor_profile_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action
ON public.audit_logs (action);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
ON public.audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
ON public.audit_logs (entity_table, entity_id);


-- ============================================================
-- 14. AUTENTIKASI ALIAS PESERTA
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_auth_login_aliases_username
ON public.auth_login_aliases (username_normalized);

CREATE INDEX IF NOT EXISTS idx_auth_login_aliases_profile
ON public.auth_login_aliases (profile_id);


-- ============================================================
-- 15. ANALISIS STATISTIK DATABASE
--
-- Membantu PostgreSQL memilih rencana query yang sesuai.
-- ============================================================

ANALYZE public.profiles;
ANALYZE public.students;
ANALYZE public.teacher_subjects;
ANALYZE public.room_proctors;
ANALYZE public.questions;
ANALYZE public.question_options;
ANALYZE public.exams;
ANALYZE public.exam_assignments;
ANALYZE public.exam_sessions;
ANALYZE public.exam_question_orders;
ANALYZE public.exam_option_orders;
ANALYZE public.exam_answers;
ANALYZE public.exam_results;
ANALYZE public.exam_violations;
ANALYZE public.session_heartbeats;
ANALYZE public.audit_logs;
ANALYZE public.auth_login_aliases;


-- ============================================================
-- SELESAI
-- ============================================================
