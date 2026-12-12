-- ============================================================
-- CBT ASTS - READ-ONLY RECONCILIATION CHECK
-- Verifies objects and service_role permissions expected by
-- migrations 081-086 after they have been applied manually.
--
-- Safe to run in Supabase SQL Editor: SELECT/metadata only.
-- This script does not create, alter, update, or delete anything.
-- ============================================================

-- 1. Required RPCs and participant view.
SELECT
  object_name,
  object_type,
  exists_in_database
FROM (
  VALUES
    ('public.admin_update_student_atomic(uuid,text,uuid,uuid)', 'function',
      to_regprocedure('public.admin_update_student_atomic(uuid,text,uuid,uuid)') IS NOT NULL),
    ('public.admin_set_student_status_atomic(uuid,boolean,uuid)', 'function',
      to_regprocedure('public.admin_set_student_status_atomic(uuid,boolean,uuid)') IS NOT NULL),
    ('public.record_exam_violation(uuid,uuid,public.violation_type,jsonb)', 'function',
      to_regprocedure('public.record_exam_violation(uuid,uuid,public.violation_type,jsonb)') IS NOT NULL),
    ('public.start_exam_session(uuid,uuid,uuid,jsonb)', 'function',
      to_regprocedure('public.start_exam_session(uuid,uuid,uuid,jsonb)') IS NOT NULL),
    ('public.submit_exam_answers_atomic(uuid,uuid,jsonb,text)', 'function',
      to_regprocedure('public.submit_exam_answers_atomic(uuid,uuid,jsonb,text)') IS NOT NULL),
    ('public.v_exam_participant_questions', 'view',
      to_regclass('public.v_exam_participant_questions') IS NOT NULL)
) AS required(object_name, object_type, exists_in_database)
ORDER BY object_type, object_name;

-- 2. Check exact service_role table privileges required by the
--    audited 17 Edge Functions.
WITH required(table_name, privilege_name) AS (
  VALUES
    ('academic_years', 'SELECT'), ('academic_years', 'INSERT'), ('academic_years', 'UPDATE'),
    ('auth_login_aliases', 'SELECT'), ('auth_login_aliases', 'INSERT'),
    ('auth_login_aliases', 'UPDATE'), ('auth_login_aliases', 'DELETE'),
    ('classes', 'SELECT'), ('classes', 'INSERT'), ('classes', 'UPDATE'), ('classes', 'DELETE'),
    ('exam_answers', 'SELECT'), ('exam_answers', 'UPDATE'),
    ('exam_assignments', 'SELECT'), ('exam_assignments', 'INSERT'),
    ('exam_assignments', 'UPDATE'), ('exam_assignments', 'DELETE'),
    ('exam_option_orders', 'SELECT'),
    ('exam_question_orders', 'SELECT'),
    ('exam_results', 'SELECT'), ('exam_results', 'INSERT'), ('exam_results', 'UPDATE'),
    ('exam_sessions', 'SELECT'), ('exam_sessions', 'UPDATE'),
    ('exam_violations', 'SELECT'),
    ('exams', 'SELECT'), ('exams', 'INSERT'), ('exams', 'UPDATE'), ('exams', 'DELETE'),
    ('profiles', 'SELECT'), ('profiles', 'UPDATE'),
    ('question_options', 'SELECT'), ('question_options', 'INSERT'), ('question_options', 'DELETE'),
    ('questions', 'SELECT'), ('questions', 'INSERT'), ('questions', 'UPDATE'), ('questions', 'DELETE'),
    ('room_proctors', 'SELECT'),
    ('session_heartbeats', 'SELECT'), ('session_heartbeats', 'INSERT'), ('session_heartbeats', 'UPDATE'),
    ('students', 'SELECT'), ('students', 'INSERT'), ('students', 'UPDATE'), ('students', 'DELETE'),
    ('subjects', 'SELECT'), ('subjects', 'INSERT'), ('subjects', 'UPDATE'), ('subjects', 'DELETE'),
    ('teacher_subjects', 'SELECT'), ('teacher_subjects', 'INSERT'), ('teacher_subjects', 'DELETE'),
    ('audit_logs', 'INSERT')
)
SELECT
  table_name,
  privilege_name,
  has_table_privilege(
    'service_role',
    format('public.%I', table_name),
    privilege_name
  ) AS granted
FROM required
ORDER BY table_name, privilege_name;

-- 3. RPC execution permissions: service_role only.
WITH required(function_signature) AS (
  VALUES
    ('public.admin_update_student_atomic(uuid,text,uuid,uuid)'),
    ('public.admin_set_student_status_atomic(uuid,boolean,uuid)'),
    ('public.record_exam_violation(uuid,uuid,public.violation_type,jsonb)'),
    ('public.start_exam_session(uuid,uuid,uuid,jsonb)'),
    ('public.submit_exam_answers_atomic(uuid,uuid,jsonb,text)')
)
SELECT
  function_signature,
  has_function_privilege('service_role', function_signature, 'EXECUTE') AS service_role_can_execute,
  has_function_privilege('anon', function_signature, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', function_signature, 'EXECUTE') AS authenticated_can_execute
FROM required
ORDER BY function_signature;

-- 4. Participant view access must remain server-only.
SELECT
  has_table_privilege('service_role', 'public.v_exam_participant_questions', 'SELECT')
    AS service_role_can_read_view,
  has_table_privilege('anon', 'public.v_exam_participant_questions', 'SELECT')
    AS anon_can_read_view,
  has_table_privilege('authenticated', 'public.v_exam_participant_questions', 'SELECT')
    AS authenticated_can_read_view;

-- 5. Runtime columns added by migration 086.
SELECT
  required.column_name,
  (actual.column_name IS NOT NULL) AS exists_in_database,
  actual.data_type,
  actual.column_default,
  actual.is_nullable
FROM (
  VALUES
    ('fullscreen_required'),
    ('heartbeat_seconds'),
    ('show_result_immediately')
) AS required(column_name)
LEFT JOIN information_schema.columns AS actual
  ON actual.table_schema = 'public'
 AND actual.table_name = 'exams'
 AND actual.column_name = required.column_name
ORDER BY required.column_name;

-- 6. Verify that the existing core tables still exist.
SELECT
  required.table_name,
  (to_regclass(format('public.%I', required.table_name)) IS NOT NULL) AS exists_in_database
FROM (
  VALUES
    ('academic_years'), ('audit_logs'), ('auth_login_aliases'), ('classes'),
    ('exam_answers'), ('exam_assignments'), ('exam_option_orders'),
    ('exam_question_orders'), ('exam_results'), ('exam_sessions'),
    ('exam_violations'), ('exams'), ('profiles'), ('question_options'),
    ('questions'), ('room_proctors'), ('rooms'), ('session_heartbeats'),
    ('students'), ('subjects'), ('teacher_subjects')
) AS required(table_name)
ORDER BY required.table_name;

-- ============================================================
-- END READ-ONLY CHECK
-- ============================================================
