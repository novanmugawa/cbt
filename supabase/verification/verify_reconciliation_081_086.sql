-- ============================================================
-- CBT ASTS - READ-ONLY VERIFICATION FOR RECONCILIATION 081-086
-- Run this only AFTER manually applying SQL files 081 through 086
-- in Supabase SQL Editor, in numeric order.
-- This script does not modify database objects or data.
-- ============================================================

-- 1. Required RPCs and participant view.
SELECT
  object_name,
  object_type,
  object_exists
FROM (
  VALUES
    (
      'admin_update_student_atomic(uuid,text,uuid,uuid)',
      'function',
      to_regprocedure('public.admin_update_student_atomic(uuid,text,uuid,uuid)') IS NOT NULL
    ),
    (
      'admin_set_student_status_atomic(uuid,boolean,uuid)',
      'function',
      to_regprocedure('public.admin_set_student_status_atomic(uuid,boolean,uuid)') IS NOT NULL
    ),
    (
      'record_exam_violation(uuid,uuid,public.violation_type,jsonb)',
      'function',
      to_regprocedure('public.record_exam_violation(uuid,uuid,public.violation_type,jsonb)') IS NOT NULL
    ),
    (
      'start_exam_session(uuid,uuid,uuid,jsonb)',
      'function',
      to_regprocedure('public.start_exam_session(uuid,uuid,uuid,jsonb)') IS NOT NULL
    ),
    (
      'submit_exam_answers_atomic(uuid,uuid,jsonb,text)',
      'function',
      to_regprocedure('public.submit_exam_answers_atomic(uuid,uuid,jsonb,text)') IS NOT NULL
    ),
    (
      'v_exam_participant_questions',
      'view',
      to_regclass('public.v_exam_participant_questions') IS NOT NULL
    )
) AS required_objects(object_name, object_type, object_exists)
ORDER BY object_type, object_name;

-- 2. Confirm service_role table privileges needed by Edge Functions.
SELECT
  table_name,
  has_table_privilege('service_role', format('public.%I', table_name), 'SELECT') AS can_select,
  has_table_privilege('service_role', format('public.%I', table_name), 'INSERT') AS can_insert,
  has_table_privilege('service_role', format('public.%I', table_name), 'UPDATE') AS can_update,
  has_table_privilege('service_role', format('public.%I', table_name), 'DELETE') AS can_delete
FROM (
  VALUES
    ('auth_login_aliases'),
    ('audit_logs'),
    ('classes'),
    ('exam_answers'),
    ('exam_assignments'),
    ('academic_years'),
    ('exam_option_orders'),
    ('exam_question_orders'),
    ('exam_results'),
    ('exam_sessions'),
    ('exam_violations'),
    ('exams'),
    ('profiles'),
    ('question_options'),
    ('questions'),
    ('room_proctors'),
    ('session_heartbeats'),
    ('students'),
    ('subjects'),
    ('teacher_subjects')
) AS expected_tables(table_name)
ORDER BY table_name;

-- 3. Confirm the participant view does not expose answer keys or rubrics.
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'v_exam_participant_questions'
ORDER BY ordinal_position;

-- 4. Confirm RLS remains enabled on the existing core tables.
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'profiles', 'students', 'classes', 'subjects',
    'exams', 'questions', 'question_options',
    'exam_assignments', 'exam_sessions',
    'exam_question_orders', 'exam_option_orders',
    'exam_answers', 'exam_results',
    'exam_violations', 'session_heartbeats'
  )
ORDER BY c.relname;

-- 5. Confirm the existing admin profile is still present and active.
SELECT id, username, full_name, role, is_active
FROM public.profiles
WHERE role::TEXT = 'admin'
ORDER BY created_at;

-- 6. Confirm exam runtime configuration columns.
SELECT
  column_name,
  data_type,
  column_default,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'exams'
  AND column_name IN (
    'fullscreen_required',
    'heartbeat_seconds',
    'show_result_immediately',
    'max_mcq_questions',
    'max_essay_questions'
  )
ORDER BY column_name;

-- ============================================================
-- END READ-ONLY VERIFICATION
-- ============================================================
