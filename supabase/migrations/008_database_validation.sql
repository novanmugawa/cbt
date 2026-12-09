
-- ============================================================
-- 008_DATABASE_VALIDATION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- 1. Memastikan data peserta valid.
-- 2. Memastikan konfigurasi asesmen valid.
-- 3. Memastikan bank soal valid.
-- 4. Memastikan pilihan jawaban valid.
-- 5. Memastikan nilai dan pelanggaran valid.
-- 6. Mencegah data tidak konsisten.
--
-- Catatan:
-- Jalankan hanya setelah migration 001-007 diaudit.
-- ============================================================


-- ============================================================
-- 1. VALIDASI PROFIL
-- ============================================================

ALTER TABLE public.profiles
ADD CONSTRAINT profiles_username_not_empty
CHECK (
  username IS NULL
  OR LENGTH(BTRIM(username)) > 0
);


ALTER TABLE public.profiles
ADD CONSTRAINT profiles_full_name_not_empty
CHECK (
  full_name IS NULL
  OR LENGTH(BTRIM(full_name)) > 0
);


-- ============================================================
-- 2. VALIDASI PESERTA
-- ============================================================

ALTER TABLE public.students
ADD CONSTRAINT students_student_number_not_empty
CHECK (
  LENGTH(BTRIM(student_number)) > 0
);


-- ============================================================
-- 3. VALIDASI RUANG
-- ============================================================

ALTER TABLE public.rooms
ADD CONSTRAINT rooms_capacity_positive
CHECK (
  capacity IS NULL OR capacity > 0
);


-- ============================================================
-- 4. VALIDASI KELAS
-- ============================================================

ALTER TABLE public.classes
ADD CONSTRAINT classes_grade_level_valid
CHECK (
  grade_level IS NULL
  OR grade_level BETWEEN 1 AND 12
);


-- ============================================================
-- 5. VALIDASI BANK SOAL
-- ============================================================

ALTER TABLE public.questions
ADD CONSTRAINT questions_points_non_negative
CHECK (points >= 0);


ALTER TABLE public.questions
ADD CONSTRAINT questions_text_not_empty
CHECK (
  LENGTH(BTRIM(question_text)) > 0
);


-- ============================================================
-- 6. VALIDASI PILIHAN JAWABAN
-- ============================================================

ALTER TABLE public.question_options
ADD CONSTRAINT question_options_label_valid
CHECK (
  option_label IN ('A', 'B', 'C', 'D', 'E')
);


ALTER TABLE public.question_options
ADD CONSTRAINT question_options_text_not_empty
CHECK (
  LENGTH(BTRIM(option_text)) > 0
);


ALTER TABLE public.question_options
ADD CONSTRAINT question_options_sort_order_positive
CHECK (sort_order >= 0);


-- ============================================================
-- 7. VALIDASI KONFIGURASI ASESMEN
-- ============================================================

ALTER TABLE public.exams
ADD CONSTRAINT exams_duration_positive
CHECK (
  duration_minutes BETWEEN 1 AND 600
);


ALTER TABLE public.exams
ADD CONSTRAINT exams_max_mcq_non_negative
CHECK (
  max_mcq_questions IS NULL
  OR max_mcq_questions >= 0
);


ALTER TABLE public.exams
ADD CONSTRAINT exams_max_essay_non_negative
CHECK (
  max_essay_questions IS NULL
  OR max_essay_questions >= 0
);


ALTER TABLE public.exams
ADD CONSTRAINT exams_max_violations_non_negative
CHECK (
  max_violations >= 0
);


ALTER TABLE public.exams
ADD CONSTRAINT exams_schedule_valid
CHECK (
  ends_at > starts_at
);


-- ============================================================
-- 8. VALIDASI SESI ASESMEN
-- ============================================================

ALTER TABLE public.exam_sessions
ADD CONSTRAINT exam_sessions_violation_non_negative
CHECK (
  violation_count >= 0
);


ALTER TABLE public.exam_sessions
ADD CONSTRAINT exam_sessions_deadline_after_start
CHECK (
  deadline_at IS NULL
  OR started_at IS NULL
  OR deadline_at >= started_at
);


ALTER TABLE public.exam_sessions
ADD CONSTRAINT exam_sessions_submission_after_start
CHECK (
  submitted_at IS NULL
  OR started_at IS NULL
  OR submitted_at >= started_at
);


-- ============================================================
-- 9. VALIDASI JAWABAN
-- ============================================================

ALTER TABLE public.exam_answers
ADD CONSTRAINT exam_answers_awarded_points_non_negative
CHECK (
  awarded_points IS NULL
  OR awarded_points >= 0
);


ALTER TABLE public.exam_answers
ADD CONSTRAINT exam_answers_feedback_length
CHECK (
  teacher_feedback IS NULL
  OR LENGTH(teacher_feedback) <= 5000
);


-- ============================================================
-- 10. VALIDASI HASIL ASESMEN
-- ============================================================

ALTER TABLE public.exam_results
ADD CONSTRAINT exam_results_scores_non_negative
CHECK (
  mcq_score >= 0
  AND essay_score >= 0
  AND total_score >= 0
  AND max_score >= 0
);


ALTER TABLE public.exam_results
ADD CONSTRAINT exam_results_total_consistent
CHECK (
  total_score = mcq_score + essay_score
);


ALTER TABLE public.exam_results
ADD CONSTRAINT exam_results_score_not_exceed_max
CHECK (
  total_score <= max_score
);


-- ============================================================
-- 11. VALIDASI PELANGGARAN
-- ============================================================

ALTER TABLE public.exam_violations
ADD CONSTRAINT exam_violations_occurrence_positive
CHECK (
  occurrence_number >= 1
);


-- ============================================================
-- 12. VALIDASI HEARTBEAT
-- ============================================================

ALTER TABLE public.session_heartbeats
ADD CONSTRAINT session_heartbeats_state_valid
CHECK (
  connection_state IN (
    'online',
    'offline',
    'unstable'
  )
);


-- ============================================================
-- SELESAI
-- ============================================================
