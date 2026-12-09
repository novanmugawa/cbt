
-- ============================================================
-- 016_DATABASE_SCHEMA_VERIFICATION.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- 1. Memeriksa tabel penting.
-- 2. Memeriksa kolom penting.
-- 3. Memeriksa foreign key.
-- 4. Memeriksa RLS.
-- 5. Memeriksa fungsi database.
--
-- Tidak mengubah data asesmen.
-- ============================================================


-- ============================================================
-- 1. VIEW PEMERIKSAAN STRUKTUR TABEL
-- ============================================================

CREATE OR REPLACE VIEW public.v_schema_table_verification
WITH (security_invoker = true)
AS
WITH required_tables(table_name) AS (
  VALUES
    ('profiles'),
    ('students'),
    ('teachers'),
    ('classes'),
    ('subjects'),
    ('rooms'),
    ('academic_years'),
    ('exams'),
    ('questions'),
    ('question_options'),
    ('exam_assignments'),
    ('exam_sessions'),
    ('exam_question_orders'),
    ('exam_option_orders'),
    ('exam_answers'),
    ('exam_results'),
    ('exam_violations'),
    ('session_heartbeats'),
    ('audit_logs'),
    ('auth_login_aliases'),
    ('teacher_subjects'),
    ('database_backup_logs'),
    ('database_restore_logs'),
    ('system_settings')
)
SELECT
  rt.table_name,
  EXISTS (
    SELECT 1
    FROM information_schema.tables t
    WHERE t.table_schema = 'public'
      AND t.table_name = rt.table_name
  ) AS exists_in_database
FROM required_tables rt;


-- ============================================================
-- 2. VIEW PEMERIKSAAN KOLOM PENTING
-- ============================================================

CREATE OR REPLACE VIEW public.v_schema_column_verification
WITH (security_invoker = true)
AS
WITH required_columns(table_name, column_name) AS (
  VALUES
    ('profiles', 'id'),
    ('profiles', 'username'),
    ('profiles', 'full_name'),
    ('profiles', 'role'),

    ('students', 'id'),
    ('students', 'profile_id'),
    ('students', 'student_number'),
    ('students', 'class_id'),

    ('exams', 'id'),
    ('exams', 'subject_id'),
    ('exams', 'title'),
    ('exams', 'duration_minutes'),
    ('exams', 'starts_at'),
    ('exams', 'ends_at'),
    ('exams', 'max_violations'),

    ('questions', 'id'),
    ('questions', 'subject_id'),
    ('questions', 'question_type'),
    ('questions', 'question_text'),
    ('questions', 'points'),

    ('question_options', 'id'),
    ('question_options', 'question_id'),
    ('question_options', 'is_correct'),

    ('exam_sessions', 'id'),
    ('exam_sessions', 'exam_id'),
    ('exam_sessions', 'student_id'),
    ('exam_sessions', 'status'),
    ('exam_sessions', 'deadline_at'),
    ('exam_sessions', 'violation_count'),

    ('exam_answers', 'id'),
    ('exam_answers', 'session_id'),
    ('exam_answers', 'question_id'),
    ('exam_answers', 'answer_data'),
    ('exam_answers', 'awarded_points'),

    ('exam_results', 'id'),
    ('exam_results', 'session_id'),
    ('exam_results', 'total_score'),
    ('exam_results', 'max_score')
)
SELECT
  rc.table_name,
  rc.column_name,
  EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = rc.table_name
      AND c.column_name = rc.column_name
  ) AS column_exists
FROM required_columns rc;


-- ============================================================
-- 3. VIEW PEMERIKSAAN FOREIGN KEY
-- ============================================================

CREATE OR REPLACE VIEW public.v_schema_foreign_key_verification
WITH (security_invoker = true)
AS
SELECT
  tc.table_name,
  kcu.column_name,
  ccu.table_name AS referenced_table,
  ccu.column_name AS referenced_column,
  tc.constraint_name
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON kcu.constraint_name = tc.constraint_name
  AND kcu.constraint_schema = tc.constraint_schema
JOIN information_schema.constraint_column_usage ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.constraint_schema = tc.constraint_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.constraint_schema = 'public';


-- ============================================================
-- 4. VIEW PEMERIKSAAN RLS
-- ============================================================

CREATE OR REPLACE VIEW public.v_schema_rls_verification
WITH (security_invoker = true)
AS
SELECT
  t.tablename AS table_name,
  t.rowsecurity AS rls_enabled,
  t.forcerowsecurity AS rls_forced
FROM pg_catalog.pg_tables t
JOIN pg_catalog.pg_class c
  ON c.relname = t.tablename
JOIN pg_catalog.pg_namespace n
  ON n.oid = c.relnamespace
  AND n.nspname = 'public'
WHERE t.schemaname = 'public';


-- ============================================================
-- 5. VIEW PEMERIKSAAN FUNGSI
-- ============================================================

CREATE OR REPLACE VIEW public.v_schema_function_verification
WITH (security_invoker = true)
AS
WITH required_functions(function_name) AS (
  VALUES
    ('submit_exam_answers_atomic'),
    ('grade_essay_answer_atomic'),
    ('update_exam_heartbeat'),
    ('record_exam_violation'),
    ('get_exam_monitoring_summary'),
    ('set_updated_at'),
    ('audit_sensitive_update'),
    ('prevent_answer_change_after_submit'),
    ('current_user_role')
)
SELECT
  rf.function_name,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n
      ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = rf.function_name
  ) AS function_exists
FROM required_functions rf;


-- ============================================================
-- 6. VIEW RINGKASAN VERIFIKASI
-- ============================================================

CREATE OR REPLACE VIEW public.v_schema_verification_summary
WITH (security_invoker = true)
AS
SELECT
  'tables'::TEXT AS component,
  COUNT(*) AS total_items,
  COUNT(*) FILTER (
    WHERE exists_in_database
  ) AS passed,
  COUNT(*) FILTER (
    WHERE NOT exists_in_database
  ) AS failed
FROM public.v_schema_table_verification

UNION ALL

SELECT
  'columns',
  COUNT(*),
  COUNT(*) FILTER (
    WHERE column_exists
  ),
  COUNT(*) FILTER (
    WHERE NOT column_exists
  )
FROM public.v_schema_column_verification

UNION ALL

SELECT
  'functions',
  COUNT(*),
  COUNT(*) FILTER (
    WHERE function_exists
  ),
  COUNT(*) FILTER (
    WHERE NOT function_exists
  )
FROM public.v_schema_function_verification;


-- ============================================================
-- 7. HAK AKSES
-- ============================================================

REVOKE ALL ON public.v_schema_table_verification
FROM PUBLIC, anon;

REVOKE ALL ON public.v_schema_column_verification
FROM PUBLIC, anon;

REVOKE ALL ON public.v_schema_foreign_key_verification
FROM PUBLIC, anon;

REVOKE ALL ON public.v_schema_rls_verification
FROM PUBLIC, anon;

REVOKE ALL ON public.v_schema_function_verification
FROM PUBLIC, anon;

REVOKE ALL ON public.v_schema_verification_summary
FROM PUBLIC, anon;


GRANT SELECT ON public.v_schema_table_verification
TO authenticated;

GRANT SELECT ON public.v_schema_column_verification
TO authenticated;

GRANT SELECT ON public.v_schema_foreign_key_verification
TO authenticated;

GRANT SELECT ON public.v_schema_rls_verification
TO authenticated;

GRANT SELECT ON public.v_schema_function_verification
TO authenticated;

GRANT SELECT ON public.v_schema_verification_summary
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
