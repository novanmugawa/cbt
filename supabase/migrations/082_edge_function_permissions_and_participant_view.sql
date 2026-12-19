-- ============================================================
-- 082_EDGE_FUNCTION_PERMISSIONS_AND_PARTICIPANT_VIEW
-- CBT ASTS - reconciliation for the existing manually-created DB.
--
-- This migration is intentionally standalone and does NOT replay
-- migrations 001-081. It grants only the operations observed in
-- the current Edge Functions and creates the safe participant view.
-- Apply only after reviewing the live schema and taking a backup.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Minimal SELECT access required by server-side Edge Functions
-- ------------------------------------------------------------
GRANT SELECT ON TABLE
  public.academic_years,
  public.auth_login_aliases,
  public.classes,
  public.exam_answers,
  public.exam_assignments,
  public.exam_option_orders,
  public.exam_question_orders,
  public.exam_results,
  public.exam_sessions,
  public.exam_violations,
  public.exams,
  public.profiles,
  public.question_options,
  public.questions,
  public.room_proctors,
  public.session_heartbeats,
  public.students,
  public.subjects,
  public.teacher_subjects
TO service_role;

-- ------------------------------------------------------------
-- 2. Explicit write privileges, limited to tables used for writes
-- ------------------------------------------------------------

-- Administration: academic year, exams, assignments, and catalog
GRANT INSERT, UPDATE ON TABLE public.academic_years TO service_role;
GRANT INSERT, UPDATE, DELETE ON TABLE public.exams TO service_role;
GRANT INSERT, UPDATE, DELETE ON TABLE public.exam_assignments TO service_role;
GRANT INSERT, UPDATE, DELETE ON TABLE public.classes TO service_role;
GRANT INSERT, UPDATE, DELETE ON TABLE public.subjects TO service_role;

-- Administration: student and teacher records
GRANT INSERT, UPDATE, DELETE ON TABLE public.students TO service_role;
GRANT UPDATE ON TABLE public.profiles TO service_role;
GRANT INSERT, DELETE ON TABLE public.teacher_subjects TO service_role;

-- Login aliases: retain the existing server-only model
GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.auth_login_aliases
TO service_role;

-- Question bank and import
GRANT INSERT, UPDATE, DELETE ON TABLE public.questions TO service_role;
GRANT INSERT, DELETE ON TABLE public.question_options TO service_role;

-- Exam runtime: heartbeat and grading
GRANT UPDATE ON TABLE public.exam_sessions TO service_role;
GRANT INSERT, UPDATE ON TABLE public.session_heartbeats TO service_role;
GRANT UPDATE ON TABLE public.exam_answers TO service_role;
GRANT INSERT, UPDATE ON TABLE public.exam_results TO service_role;

-- Audit records are append-only from Edge Functions
GRANT INSERT ON TABLE public.audit_logs TO service_role;

-- ------------------------------------------------------------
-- 3. Safe participant question view
--
-- No answer key, explanation, essay rubric, or private question
-- metadata is exposed. Essay questions remain visible because
-- options are LEFT JOINed.
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_exam_participant_questions
WITH (security_invoker = true)
AS
SELECT
  qq.session_id,
  qq.question_position,
  q.id AS question_id,
  q.question_type,
  q.question_text,
  q.question_media,
  q.points,
  oo.option_id,
  oo.option_position,
  qo.option_label,
  qo.option_text,
  qo.option_media
FROM public.exam_question_orders AS qq
JOIN public.questions AS q
  ON q.id = qq.question_id
LEFT JOIN public.exam_option_orders AS oo
  ON oo.session_id = qq.session_id
 AND oo.question_id = qq.question_id
LEFT JOIN public.question_options AS qo
  ON qo.id = oo.option_id
 AND qo.question_id = qq.question_id;

REVOKE ALL PRIVILEGES
ON TABLE public.v_exam_participant_questions
FROM PUBLIC, anon, authenticated;

GRANT SELECT
ON TABLE public.v_exam_participant_questions
TO service_role;

COMMENT ON VIEW public.v_exam_participant_questions IS
'Safe participant-facing question data for exam-start Edge Function. Excludes answer keys, explanations, and essay rubrics.';

-- ------------------------------------------------------------
-- 4. Do not open public schema or grant broad table privileges.
-- RLS and authenticated-user grants remain unchanged.
-- ------------------------------------------------------------

-- ============================================================
-- END 082
-- ============================================================
