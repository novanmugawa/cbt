
-- ============================================================
-- 017_DATABASE_PREFLIGHT_CHECKS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Pemeriksaan awal sebelum sistem digunakan.
-- Tidak mengubah data peserta maupun data asesmen.
-- ============================================================


-- ============================================================
-- 1. PEMERIKSAAN KONFIGURASI SEKOLAH
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_school_settings
WITH (security_invoker = true)
AS
SELECT
  setting_key,
  CASE
    WHEN setting_value IS NULL THEN FALSE
    ELSE TRUE
  END AS configuration_available,
  updated_at
FROM public.system_settings
WHERE setting_key IN (
  'school_identity',
  'exam_defaults',
  'system_preferences'
);


-- ============================================================
-- 2. PEMERIKSAAN SOAL PILIHAN GANDA
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_question_quality
WITH (security_invoker = true)
AS
SELECT
  q.id AS question_id,
  q.subject_id,
  q.question_type::TEXT AS question_type,
  q.is_active,
  COUNT(o.id) AS option_count,
  COUNT(o.id) FILTER (
    WHERE o.is_correct = TRUE
  ) AS correct_option_count,

  CASE
    WHEN q.question_type::TEXT = 'multiple_choice'
      AND COUNT(o.id) < 2
      THEN 'INSUFFICIENT_OPTIONS'

    WHEN q.question_type::TEXT = 'multiple_choice'
      AND COUNT(o.id) FILTER (
        WHERE o.is_correct = TRUE
      ) <> 1
      THEN 'INVALID_CORRECT_OPTION'

    WHEN q.question_type::TEXT = 'essay'
      AND q.essay_rubric IS NULL
      THEN 'MISSING_RUBRIC'

    ELSE 'OK'
  END AS quality_status

FROM public.questions q

LEFT JOIN public.question_options o
  ON o.question_id = q.id

WHERE q.is_active = TRUE

GROUP BY
  q.id,
  q.subject_id,
  q.question_type,
  q.is_active,
  q.essay_rubric;


-- ============================================================
-- 3. PEMERIKSAAN ASESMEN
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_exam_configuration
WITH (security_invoker = true)
AS
SELECT
  e.id AS exam_id,
  e.title,
  e.status::TEXT AS exam_status,
  e.duration_minutes,
  e.starts_at,
  e.ends_at,
  e.max_violations,

  CASE
    WHEN e.duration_minutes <= 0
      THEN 'INVALID_DURATION'

    WHEN e.max_violations < 0
      THEN 'INVALID_VIOLATION_LIMIT'

    WHEN e.ends_at IS NOT NULL
      AND e.starts_at IS NOT NULL
      AND e.ends_at <= e.starts_at
      THEN 'INVALID_EXAM_SCHEDULE'

    WHEN NOT EXISTS (
      SELECT 1
      FROM public.exam_assignments ea
      WHERE ea.exam_id = e.id
        AND ea.is_eligible = TRUE
    )
      THEN 'NO_ELIGIBLE_PARTICIPANTS'

    ELSE 'OK'
  END AS configuration_status

FROM public.exams e;


-- ============================================================
-- 4. PEMERIKSAAN PESERTA
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_student_accounts
WITH (security_invoker = true)
AS
SELECT
  s.id AS student_id,
  s.student_number,
  s.is_active,
  p.username,
  p.full_name,

  CASE
    WHEN s.is_active = FALSE
      THEN 'INACTIVE_STUDENT'

    WHEN p.is_active = FALSE
      THEN 'INACTIVE_PROFILE'

    WHEN p.username IS NULL
      OR TRIM(p.username) = ''
      THEN 'MISSING_USERNAME'

    WHEN NOT EXISTS (
      SELECT 1
      FROM public.auth_login_aliases ala
      WHERE ala.profile_id = s.profile_id
    )
      THEN 'MISSING_LOGIN_ALIAS'

    ELSE 'OK'
  END AS account_status

FROM public.students s

JOIN public.profiles p
  ON p.id = s.profile_id;


-- ============================================================
-- 5. PEMERIKSAAN PENUGASAN PESERTA
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_exam_assignments
WITH (security_invoker = true)
AS
SELECT
  ea.exam_id,
  e.title AS exam_title,
  COUNT(*) AS total_assignments,

  COUNT(*) FILTER (
    WHERE ea.is_eligible = TRUE
  ) AS eligible_participants,

  COUNT(*) FILTER (
    WHERE ea.is_eligible = FALSE
  ) AS ineligible_participants

FROM public.exam_assignments ea

JOIN public.exams e
  ON e.id = ea.exam_id

GROUP BY
  ea.exam_id,
  e.title;


-- ============================================================
-- 6. RINGKASAN PEMERIKSAAN SOAL
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_question_summary
WITH (security_invoker = true)
AS
SELECT
  quality_status,
  COUNT(*) AS total_questions
FROM public.v_preflight_question_quality
GROUP BY quality_status;


-- ============================================================
-- 7. RINGKASAN PEMERIKSAAN ASESMEN
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_exam_summary
WITH (security_invoker = true)
AS
SELECT
  configuration_status,
  COUNT(*) AS total_exams
FROM public.v_preflight_exam_configuration
GROUP BY configuration_status;


-- ============================================================
-- 8. RINGKASAN PEMERIKSAAN AKUN
-- ============================================================

CREATE OR REPLACE VIEW public.v_preflight_account_summary
WITH (security_invoker = true)
AS
SELECT
  account_status,
  COUNT(*) AS total_students
FROM public.v_preflight_student_accounts
GROUP BY account_status;


-- ============================================================
-- 9. BATASI AKSES
-- ============================================================

REVOKE ALL ON public.v_preflight_school_settings
FROM PUBLIC, anon;

REVOKE ALL ON public.v_preflight_question_quality
FROM PUBLIC, anon;

REVOKE ALL ON public.v_preflight_exam_configuration
FROM PUBLIC, anon;

REVOKE ALL ON public.v_preflight_student_accounts
FROM PUBLIC, anon;

REVOKE ALL ON public.v_preflight_exam_assignments
FROM PUBLIC, anon;

REVOKE ALL ON public.v_preflight_question_summary
FROM PUBLIC, anon;

REVOKE ALL ON public.v_preflight_exam_summary
FROM PUBLIC, anon;

REVOKE ALL ON public.v_preflight_account_summary
FROM PUBLIC, anon;


GRANT SELECT ON public.v_preflight_school_settings
TO authenticated;

GRANT SELECT ON public.v_preflight_question_quality
TO authenticated;

GRANT SELECT ON public.v_preflight_exam_configuration
TO authenticated;

GRANT SELECT ON public.v_preflight_student_accounts
TO authenticated;

GRANT SELECT ON public.v_preflight_exam_assignments
TO authenticated;

GRANT SELECT ON public.v_preflight_question_summary
TO authenticated;

GRANT SELECT ON public.v_preflight_exam_summary
TO authenticated;

GRANT SELECT ON public.v_preflight_account_summary
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
