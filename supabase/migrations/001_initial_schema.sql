
-- ============================================================
-- CBT ASTS
-- SMK MUHAMMADIYAH 3 WATES
-- DATABASE INITIAL SCHEMA
-- Tahun Pelajaran 2026/2027
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. ENUM TYPES
-- ============================================================

CREATE TYPE public.user_role AS ENUM (
  'admin',
  'teacher',
  'proctor',
  'student'
);

CREATE TYPE public.question_type AS ENUM (
  'multiple_choice',
  'essay'
);

CREATE TYPE public.exam_status AS ENUM (
  'draft',
  'published',
  'ongoing',
  'completed',
  'archived'
);

CREATE TYPE public.exam_session_status AS ENUM (
  'not_started',
  'in_progress',
  'submitted',
  'auto_submitted',
  'expired',
  'locked'
);

CREATE TYPE public.violation_type AS ENUM (
  'tab_switch',
  'window_blur',
  'fullscreen_exit',
  'visibility_hidden',
  'copy_attempt',
  'context_menu',
  'multiple_screen'
);

-- ============================================================
-- 2. ACADEMIC YEARS
-- ============================================================

CREATE TABLE public.academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(20) NOT NULL UNIQUE,
  semester VARCHAR(20) NOT NULL,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 3. PROFILES
-- ============================================================

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username VARCHAR(80) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  role public.user_role NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 4. ROOMS
-- ============================================================

CREATE TABLE public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL UNIQUE,
  location_note TEXT,
  capacity INTEGER NOT NULL DEFAULT 30 CHECK (capacity > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 5. CLASSES
-- ============================================================

CREATE TABLE public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  grade_level VARCHAR(20) NOT NULL,
  major VARCHAR(150),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (name, grade_level)
);

-- ============================================================
-- 6. STUDENTS
-- ============================================================

CREATE TABLE public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_number VARCHAR(50) NOT NULL UNIQUE,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 7. TEACHERS
-- ============================================================

CREATE TABLE public.teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_number VARCHAR(50) UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 8. SUBJECTS
-- ============================================================

CREATE TABLE public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  subject_code VARCHAR(30) UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 9. TEACHER SUBJECTS
-- ============================================================

CREATE TABLE public.teacher_subjects (
  teacher_profile_id UUID NOT NULL
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL
    REFERENCES public.subjects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (teacher_profile_id, subject_id)
);

-- ============================================================
-- 10. ROOM PROCTORS
-- ============================================================

CREATE TABLE public.room_proctors (
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  proctor_profile_id UUID NOT NULL
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, proctor_profile_id)
);

-- ============================================================
-- 11. QUESTIONS
-- ============================================================

CREATE TABLE public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL
    REFERENCES public.subjects(id) ON DELETE RESTRICT,
  question_type public.question_type NOT NULL,
  question_text TEXT NOT NULL,
  question_media JSONB,
  explanation TEXT,
  points NUMERIC(8,2) NOT NULL DEFAULT 1 CHECK (points >= 0),
  essay_rubric JSONB,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 12. QUESTION OPTIONS
-- ============================================================

CREATE TABLE public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL
    REFERENCES public.questions(id) ON DELETE CASCADE,
  option_label VARCHAR(5) NOT NULL,
  option_text TEXT NOT NULL,
  option_media JSONB,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (question_id, option_label)
);

-- ============================================================
-- 13. EXAMS
-- ============================================================

CREATE TABLE public.exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID NOT NULL
    REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  subject_id UUID NOT NULL
    REFERENCES public.subjects(id) ON DELETE RESTRICT,
  title VARCHAR(200) NOT NULL,
  instructions TEXT,
  duration_minutes INTEGER NOT NULL
    CHECK (duration_minutes > 0),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  token_hash TEXT,
  status public.exam_status NOT NULL DEFAULT 'draft',
  shuffle_questions BOOLEAN NOT NULL DEFAULT TRUE,
  shuffle_options BOOLEAN NOT NULL DEFAULT TRUE,
  max_mcq_questions INTEGER,
  max_essay_questions INTEGER,
  max_violations INTEGER NOT NULL DEFAULT 3
    CHECK (max_violations >= 0),
  violation_policy JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at),
  CHECK (max_mcq_questions IS NULL OR max_mcq_questions >= 0),
  CHECK (max_essay_questions IS NULL OR max_essay_questions >= 0)
);

-- ============================================================
-- 14. EXAM ASSIGNMENTS
-- ============================================================

CREATE TABLE public.exam_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL
    REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL
    REFERENCES public.students(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (exam_id, student_id)
);

-- ============================================================
-- 15. EXAM SESSIONS
-- ============================================================

CREATE TABLE public.exam_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL
    REFERENCES public.exams(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL
    REFERENCES public.students(id) ON DELETE RESTRICT,
  status public.exam_session_status NOT NULL DEFAULT 'not_started',
  started_at TIMESTAMPTZ,
  deadline_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  last_heartbeat_at TIMESTAMPTZ,
  violation_count INTEGER NOT NULL DEFAULT 0,
  locked_at TIMESTAMPTZ,
  lock_reason TEXT,
  client_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (exam_id, student_id)
);

-- ============================================================
-- 16. EXAM QUESTION ORDERS
-- ============================================================

CREATE TABLE public.exam_question_orders (
  session_id UUID NOT NULL
    REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  question_id UUID NOT NULL
    REFERENCES public.questions(id) ON DELETE RESTRICT,
  question_position INTEGER NOT NULL CHECK (question_position > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_id, question_id),
  UNIQUE (session_id, question_position)
);

-- ============================================================
-- 17. EXAM OPTION ORDERS
-- ============================================================

CREATE TABLE public.exam_option_orders (
  session_id UUID NOT NULL,
  question_id UUID NOT NULL,
  option_id UUID NOT NULL
    REFERENCES public.question_options(id) ON DELETE RESTRICT,
  option_position INTEGER NOT NULL CHECK (option_position > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_id, question_id, option_id),
  UNIQUE (session_id, question_id, option_position),
  FOREIGN KEY (session_id, question_id)
    REFERENCES public.exam_question_orders(session_id, question_id)
    ON DELETE CASCADE
);

-- ============================================================
-- 18. EXAM ANSWERS
-- ============================================================

CREATE TABLE public.exam_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL,
  question_id UUID NOT NULL,
  answer_data JSONB,
  is_doubtful BOOLEAN NOT NULL DEFAULT FALSE,
  is_correct BOOLEAN,
  awarded_points NUMERIC(8,2) NOT NULL DEFAULT 0,
  graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ,
  teacher_feedback TEXT,
  submitted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, question_id),
  FOREIGN KEY (session_id, question_id)
    REFERENCES public.exam_question_orders(session_id, question_id)
    ON DELETE CASCADE
);

-- ============================================================
-- 19. EXAM RESULTS
-- ============================================================

CREATE TABLE public.exam_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL UNIQUE
    REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  mcq_score NUMERIC(10,2) NOT NULL DEFAULT 0,
  essay_score NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_score NUMERIC(10,2) NOT NULL DEFAULT 0,
  max_score NUMERIC(10,2) NOT NULL DEFAULT 0,
  essay_graded BOOLEAN NOT NULL DEFAULT FALSE,
  finalized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 20. EXAM VIOLATIONS
-- ============================================================

CREATE TABLE public.exam_violations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL
    REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  violation_type public.violation_type NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  occurrence_number INTEGER NOT NULL DEFAULT 1,
  action_taken VARCHAR(50),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- ============================================================
-- 21. SESSION HEARTBEATS
-- ============================================================

CREATE TABLE public.session_heartbeats (
  session_id UUID PRIMARY KEY
    REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  connection_state VARCHAR(20) NOT NULL DEFAULT 'online',
  client_metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

-- ============================================================
-- 22. AUDIT LOGS
-- ============================================================

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action VARCHAR(100) NOT NULL,
  entity_table VARCHAR(100),
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 23. UPDATED_AT TRIGGER
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER students_updated_at
BEFORE UPDATE ON public.students
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER questions_updated_at
BEFORE UPDATE ON public.questions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER exams_updated_at
BEFORE UPDATE ON public.exams
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER exam_sessions_updated_at
BEFORE UPDATE ON public.exam_sessions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER exam_answers_updated_at
BEFORE UPDATE ON public.exam_answers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER exam_results_updated_at
BEFORE UPDATE ON public.exam_results
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- 24. INDEXES
-- ============================================================

CREATE INDEX idx_profiles_role
  ON public.profiles(role);

CREATE INDEX idx_students_class
  ON public.students(class_id);

CREATE INDEX idx_students_room
  ON public.students(room_id);

CREATE INDEX idx_questions_subject
  ON public.questions(subject_id);

CREATE INDEX idx_question_options_question
  ON public.question_options(question_id);

CREATE INDEX idx_exams_subject
  ON public.exams(subject_id);

CREATE INDEX idx_exams_schedule
  ON public.exams(starts_at, ends_at);

CREATE INDEX idx_exam_assignments_student
  ON public.exam_assignments(student_id);

CREATE INDEX idx_exam_sessions_exam
  ON public.exam_sessions(exam_id);

CREATE INDEX idx_exam_sessions_student
  ON public.exam_sessions(student_id);

CREATE INDEX idx_exam_sessions_status
  ON public.exam_sessions(status);

CREATE INDEX idx_exam_answers_session
  ON public.exam_answers(session_id);

CREATE INDEX idx_exam_violations_session
  ON public.exam_violations(session_id);

CREATE INDEX idx_audit_logs_created
  ON public.audit_logs(created_at DESC);

-- ============================================================
-- 25. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_proctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_question_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_option_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_heartbeats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 26. SECURITY HELPER FUNCTIONS
-- ============================================================

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = (SELECT auth.uid())
    AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    public.current_user_role() = 'admin'::public.user_role,
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    public.current_user_role() IN (
      'admin'::public.user_role,
      'teacher'::public.user_role,
      'proctor'::public.user_role
    ),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_user_role()
  TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.is_admin()
  TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.is_staff()
  TO authenticated, service_role;

-- ============================================================
-- 27. BASIC RLS POLICIES
-- ============================================================

-- User can read their own profile
CREATE POLICY "profile_read_own"
ON public.profiles
FOR SELECT
TO authenticated
USING (id = (SELECT auth.uid()));

-- Admin can read all profiles
CREATE POLICY "profile_admin_read_all"
ON public.profiles
FOR SELECT
TO authenticated
USING (public.is_admin());

-- Admin can manage profiles
CREATE POLICY "profile_admin_manage"
ON public.profiles
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Active users can read basic academic data
CREATE POLICY "academic_year_read_authenticated"
ON public.academic_years
FOR SELECT
TO authenticated
USING (TRUE);

CREATE POLICY "classes_read_authenticated"
ON public.classes
FOR SELECT
TO authenticated
USING (TRUE);

CREATE POLICY "subjects_read_authenticated"
ON public.subjects
FOR SELECT
TO authenticated
USING (TRUE);

-- Admin manages academic data
CREATE POLICY "academic_year_admin_manage"
ON public.academic_years
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "classes_admin_manage"
ON public.classes
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "subjects_admin_manage"
ON public.subjects
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Student reads their own student record
CREATE POLICY "student_read_own"
ON public.students
FOR SELECT
TO authenticated
USING (profile_id = (SELECT auth.uid()));

CREATE POLICY "student_admin_read_all"
ON public.students
FOR SELECT
TO authenticated
USING (public.is_admin());

-- Staff reads student records
CREATE POLICY "student_staff_read"
ON public.students
FOR SELECT
TO authenticated
USING (public.is_staff());

-- Admin manages students
CREATE POLICY "student_admin_manage"
ON public.students
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Teacher reads their subject assignments
CREATE POLICY "teacher_subject_read_own"
ON public.teacher_subjects
FOR SELECT
TO authenticated
USING (teacher_profile_id = (SELECT auth.uid()));

CREATE POLICY "teacher_subject_admin_manage"
ON public.teacher_subjects
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Staff reads rooms and room assignments
CREATE POLICY "rooms_staff_read"
ON public.rooms
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "rooms_admin_manage"
ON public.rooms
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "room_proctor_read_own"
ON public.room_proctors
FOR SELECT
TO authenticated
USING (proctor_profile_id = (SELECT auth.uid()));

CREATE POLICY "room_proctor_admin_manage"
ON public.room_proctors
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Question bank access
CREATE POLICY "questions_staff_read"
ON public.questions
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "questions_admin_manage"
ON public.questions
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "question_options_staff_read"
ON public.question_options
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "question_options_admin_manage"
ON public.question_options
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Exams
CREATE POLICY "exams_staff_read"
ON public.exams
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "exams_admin_manage"
ON public.exams
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Assignments
CREATE POLICY "assignment_student_read_own"
ON public.exam_assignments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = exam_assignments.student_id
      AND s.profile_id = (SELECT auth.uid())
  )
);

CREATE POLICY "assignment_staff_read"
ON public.exam_assignments
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "assignment_admin_manage"
ON public.exam_assignments
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Sessions
CREATE POLICY "session_student_read_own"
ON public.exam_sessions
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = exam_sessions.student_id
      AND s.profile_id = (SELECT auth.uid())
  )
);

CREATE POLICY "session_staff_read"
ON public.exam_sessions
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "session_admin_manage"
ON public.exam_sessions
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Question order
CREATE POLICY "question_order_student_read"
ON public.exam_question_orders
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.exam_sessions es
    JOIN public.students s ON s.id = es.student_id
    WHERE es.id = exam_question_orders.session_id
      AND s.profile_id = (SELECT auth.uid())
  )
);

CREATE POLICY "question_order_staff_read"
ON public.exam_question_orders
FOR SELECT
TO authenticated
USING (public.is_staff());

-- Option order
CREATE POLICY "option_order_student_read"
ON public.exam_option_orders
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.exam_sessions es
    JOIN public.students s ON s.id = es.student_id
    WHERE es.id = exam_option_orders.session_id
      AND s.profile_id = (SELECT auth.uid())
  )
);

CREATE POLICY "option_order_staff_read"
ON public.exam_option_orders
FOR SELECT
TO authenticated
USING (public.is_staff());

-- Answers
CREATE POLICY "answer_student_read_own"
ON public.exam_answers
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.exam_sessions es
    JOIN public.students s ON s.id = es.student_id
    WHERE es.id = exam_answers.session_id
      AND s.profile_id = (SELECT auth.uid())
  )
);

CREATE POLICY "answer_staff_read"
ON public.exam_answers
FOR SELECT
TO authenticated
USING (public.is_staff());

-- Results
CREATE POLICY "result_student_read_own"
ON public.exam_results
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.exam_sessions es
    JOIN public.students s ON s.id = es.student_id
    WHERE es.id = exam_results.session_id
      AND s.profile_id = (SELECT auth.uid())
  )
);

CREATE POLICY "result_staff_read"
ON public.exam_results
FOR SELECT
TO authenticated
USING (public.is_staff());

-- Violations
CREATE POLICY "violation_staff_read"
ON public.exam_violations
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "violation_student_read_own"
ON public.exam_violations
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.exam_sessions es
    JOIN public.students s ON s.id = es.student_id
    WHERE es.id = exam_violations.session_id
      AND s.profile_id = (SELECT auth.uid())
  )
);

-- Heartbeats
CREATE POLICY "heartbeat_staff_read"
ON public.session_heartbeats
FOR SELECT
TO authenticated
USING (public.is_staff());

-- Audit logs
CREATE POLICY "audit_admin_read"
ON public.audit_logs
FOR SELECT
TO authenticated
USING (public.is_admin());

-- ============================================================
-- 28. PRIVILEGES
-- ============================================================

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;

REVOKE INSERT, UPDATE, DELETE
ON public.profiles,
   public.students,
   public.teachers,
   public.exam_answers,
   public.exam_results,
   public.exam_sessions,
   public.exam_violations,
   public.session_heartbeats,
   public.audit_logs
FROM anon, authenticated;

-- Trusted Edge Functions use service_role.
-- Never expose the service role key to browser code.

-- ============================================================
-- END OF INITIAL SCHEMA
-- ============================================================
