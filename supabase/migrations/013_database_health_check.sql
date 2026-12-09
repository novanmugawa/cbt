
-- ============================================================
-- 013_DATABASE_HEALTH_CHECK.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- 1. Memeriksa keberadaan tabel penting.
-- 2. Memeriksa status Row Level Security.
-- 3. Memeriksa keberadaan indeks.
-- 4. Memeriksa fungsi database penting.
-- 5. Menyediakan ringkasan kesehatan database.
--
-- File ini hanya membuat VIEW pemeriksaan.
-- Tidak mengubah data peserta atau data asesmen.
-- ============================================================


-- ============================================================
-- 1. VIEW PEMERIKSAAN TABEL
-- ============================================================

CREATE OR REPLACE VIEW public.v_health_tables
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
    ('teacher_subjects')
)
SELECT
  rt.table_name,
  (c.table_name IS NOT NULL) AS table_exists,
  CASE
    WHEN c.table_name IS NOT NULL THEN 'READY'
    ELSE 'MISSING'
  END AS health_status
FROM required_tables rt
LEFT JOIN information_schema.tables c
  ON c.table_schema = 'public'
  AND c.table_name = rt.table_name;


-- ============================================================
-- 2. VIEW PEMERIKSAAN RLS
-- ============================================================

CREATE OR REPLACE VIEW public.v_health_rls
WITH (security_invoker = true)
AS
SELECT
  t.tablename AS table_name,
  t.rowsecurity AS rls_enabled,
  CASE
    WHEN t.rowsecurity THEN 'ENABLED'
    ELSE 'DISABLED'
  END AS health_status
FROM pg_catalog.pg_tables t
WHERE t.schemaname = 'public'
ORDER BY t.tablename;


-- ============================================================
-- 3. VIEW PEMERIKSAAN INDEKS
-- ============================================================

CREATE OR REPLACE VIEW public.v_health_indexes
WITH (security_invoker = true)
AS
SELECT
  tablename AS table_name,
  COUNT(*) AS total_indexes,
  COUNT(*) FILTER (
    WHERE indexdef ILIKE '%UNIQUE%'
  ) AS unique_indexes
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
GROUP BY tablename;


-- ============================================================
-- 4. VIEW PEMERIKSAAN FUNGSI DATABASE
-- ============================================================

CREATE OR REPLACE VIEW public.v_health_functions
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
    ('prevent_answer_change_after_submit')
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
  ) AS function_exists,
  CASE
    WHEN EXISTS (
      SELECT 1
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n
        ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = rf.function_name
    )
    THEN 'READY'
    ELSE 'MISSING'
  END AS health_status
FROM required_functions rf;


-- ============================================================
-- 5. VIEW RINGKASAN KESEHATAN DATABASE
-- ============================================================

CREATE OR REPLACE VIEW public.v_database_health_summary
WITH (security_invoker = true)
AS
SELECT
  'tables'::TEXT AS component,
  COUNT(*) FILTER (
    WHERE health_status = 'READY'
  ) AS ready_count,
  COUNT(*) FILTER (
    WHERE health_status = 'MISSING'
  ) AS missing_count
FROM public.v_health_tables

UNION ALL

SELECT
  'rls_tables',
  COUNT(*) FILTER (
    WHERE rls_enabled = TRUE
  ),
  COUNT(*) FILTER (
    WHERE rls_enabled = FALSE
  )
FROM public.v_health_rls

UNION ALL

SELECT
  'functions',
  COUNT(*) FILTER (
    WHERE function_exists = TRUE
  ),
  COUNT(*) FILTER (
    WHERE function_exists = FALSE
  )
FROM public.v_health_functions;


-- ============================================================
-- 6. VIEW STATUS KOMPONEN ASESMEN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_system_health
WITH (security_invoker = true)
AS
SELECT
  (SELECT COUNT(*) FROM public.students)
    AS total_students,

  (SELECT COUNT(*) FROM public.exams)
    AS total_exams,

  (SELECT COUNT(*) FROM public.questions)
    AS total_questions,

  (SELECT COUNT(*) FROM public.exam_sessions)
    AS total_sessions,

  (SELECT COUNT(*)
   FROM public.exam_sessions
   WHERE status::TEXT = 'in_progress')
    AS active_sessions,

  (SELECT COUNT(*)
   FROM public.exam_sessions
   WHERE status::TEXT IN ('submitted', 'auto_submitted'))
    AS submitted_sessions,

  (SELECT COUNT(*)
   FROM public.exam_sessions
   WHERE status::TEXT = 'locked')
    AS locked_sessions,

  (SELECT COUNT(*)
   FROM public.exam_violations)
    AS total_violations;


-- ============================================================
-- 7. HAK AKSES VIEW HEALTH CHECK
-- ============================================================

REVOKE ALL ON public.v_health_tables
FROM PUBLIC, anon;

REVOKE ALL ON public.v_health_rls
FROM PUBLIC, anon;

REVOKE ALL ON public.v_health_indexes
FROM PUBLIC, anon;

REVOKE ALL ON public.v_health_functions
FROM PUBLIC, anon;

REVOKE ALL ON public.v_database_health_summary
FROM PUBLIC, anon;

REVOKE ALL ON public.v_exam_system_health
FROM PUBLIC, anon;


GRANT SELECT ON public.v_health_tables
TO authenticated;

GRANT SELECT ON public.v_health_rls
TO authenticated;

GRANT SELECT ON public.v_health_indexes
TO authenticated;

GRANT SELECT ON public.v_health_functions
TO authenticated;

GRANT SELECT ON public.v_database_health_summary
TO authenticated;

GRANT SELECT ON public.v_exam_system_health
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
