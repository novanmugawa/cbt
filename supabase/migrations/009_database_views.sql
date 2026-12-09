
-- ============================================================
-- 009_DATABASE_VIEWS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- Membuat tampilan data untuk dashboard dan laporan.
--
-- Catatan keamanan:
-- Semua view menggunakan security_invoker agar hak akses
-- mengikuti RLS pengguna yang menjalankan query.
-- ============================================================


-- ============================================================
-- 1. VIEW DATA PESERTA DAN KELAS
-- ============================================================

CREATE OR REPLACE VIEW public.v_students_overview
WITH (security_invoker = true)
AS
SELECT
  s.id AS student_id,
  s.profile_id,
  p.username,
  p.full_name,
  s.student_number,
  c.name AS class_name,
  c.grade_level,
  c.major,
  r.name AS room_name,
  s.is_active
FROM public.students s
JOIN public.profiles p
  ON p.id = s.profile_id
LEFT JOIN public.classes c
  ON c.id = s.class_id
LEFT JOIN public.rooms r
  ON r.id = s.room_id;


-- ============================================================
-- 2. VIEW RINGKASAN STATUS ASESMEN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_participant_summary
WITH (security_invoker = true)
AS
SELECT
  e.id AS exam_id,
  e.title AS exam_title,
  e.status AS exam_status,
  e.starts_at,
  e.ends_at,

  COUNT(DISTINCT ea.student_id)
    FILTER (WHERE ea.is_eligible = TRUE)
    AS total_assigned,

  COUNT(DISTINCT es.student_id)
    FILTER (WHERE es.status::TEXT = 'not_started')
    AS not_started,

  COUNT(DISTINCT es.student_id)
    FILTER (WHERE es.status::TEXT = 'in_progress')
    AS in_progress,

  COUNT(DISTINCT es.student_id)
    FILTER (WHERE es.status::TEXT = 'locked')
    AS locked,

  COUNT(DISTINCT es.student_id)
    FILTER (
      WHERE es.status::TEXT IN ('submitted', 'auto_submitted')
    )
    AS submitted,

  COUNT(DISTINCT es.student_id)
    FILTER (WHERE es.status::TEXT = 'expired')
    AS expired

FROM public.exams e

LEFT JOIN public.exam_assignments ea
  ON ea.exam_id = e.id

LEFT JOIN public.exam_sessions es
  ON es.exam_id = e.id
  AND es.student_id = ea.student_id

GROUP BY
  e.id,
  e.title,
  e.status,
  e.starts_at,
  e.ends_at;


-- ============================================================
-- 3. VIEW MONITORING PESERTA
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_live_monitoring
WITH (security_invoker = true)
AS
SELECT
  es.id AS session_id,
  es.exam_id,
  e.title AS exam_title,

  es.student_id,
  p.full_name AS student_name,
  p.username,
  s.student_number,

  c.name AS class_name,
  r.name AS room_name,

  es.status AS session_status,
  es.started_at,
  es.deadline_at,
  es.submitted_at,

  es.violation_count,
  es.locked_at,
  es.lock_reason,

  hb.last_seen_at,
  hb.connection_state,

  CASE
    WHEN es.status::TEXT <> 'in_progress'
      THEN es.status::TEXT

    WHEN hb.last_seen_at IS NULL
      THEN 'unknown'

    WHEN hb.last_seen_at < NOW() - INTERVAL '60 seconds'
      THEN 'offline'

    WHEN hb.connection_state = 'unstable'
      THEN 'unstable'

    WHEN hb.connection_state = 'offline'
      THEN 'offline'

    ELSE 'online'
  END AS live_connection_status

FROM public.exam_sessions es

JOIN public.exams e
  ON e.id = es.exam_id

JOIN public.students s
  ON s.id = es.student_id

JOIN public.profiles p
  ON p.id = s.profile_id

LEFT JOIN public.classes c
  ON c.id = s.class_id

LEFT JOIN public.rooms r
  ON r.id = s.room_id

LEFT JOIN public.session_heartbeats hb
  ON hb.session_id = es.id;


-- ============================================================
-- 4. VIEW JAWABAN ESAI BELUM DINILAI
-- ============================================================

CREATE OR REPLACE VIEW public.v_essay_grading_queue
WITH (security_invoker = true)
AS
SELECT
  a.id AS answer_id,
  a.session_id,
  a.question_id,

  es.exam_id,
  e.title AS exam_title,
  e.subject_id,

  es.student_id,
  p.full_name AS student_name,
  p.username,
  s.student_number,

  c.name AS class_name,

  q.question_text,
  q.question_media,
  q.essay_rubric,
  q.points AS maximum_points,

  a.answer_data,
  a.awarded_points,
  a.graded_by,
  a.graded_at,
  a.teacher_feedback,

  es.submitted_at

FROM public.exam_answers a

JOIN public.exam_sessions es
  ON es.id = a.session_id

JOIN public.exams e
  ON e.id = es.exam_id

JOIN public.questions q
  ON q.id = a.question_id

JOIN public.students s
  ON s.id = es.student_id

JOIN public.profiles p
  ON p.id = s.profile_id

LEFT JOIN public.classes c
  ON c.id = s.class_id

WHERE q.question_type::TEXT = 'essay'
  AND es.status::TEXT IN (
    'submitted',
    'auto_submitted',
    'expired'
  );


-- ============================================================
-- 5. VIEW REKAP NILAI PESERTA
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_results_overview
WITH (security_invoker = true)
AS
SELECT
  er.id AS result_id,
  er.session_id,

  es.exam_id,
  e.title AS exam_title,
  e.subject_id,

  es.student_id,
  p.full_name AS student_name,
  p.username,
  s.student_number,

  c.name AS class_name,

  er.mcq_score,
  er.essay_score,
  er.total_score,
  er.max_score,

  CASE
    WHEN er.max_score > 0
      THEN ROUND(
        (er.total_score / er.max_score) * 100,
        2
      )
    ELSE 0
  END AS score_percentage,

  er.essay_graded,
  er.finalized_at,

  es.submitted_at

FROM public.exam_results er

JOIN public.exam_sessions es
  ON es.id = er.session_id

JOIN public.exams e
  ON e.id = es.exam_id

JOIN public.students s
  ON s.id = es.student_id

JOIN public.profiles p
  ON p.id = s.profile_id

LEFT JOIN public.classes c
  ON c.id = s.class_id;


-- ============================================================
-- 6. VIEW STATISTIK PELANGGARAN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_violation_summary
WITH (security_invoker = true)
AS
SELECT
  es.exam_id,
  e.title AS exam_title,

  es.id AS session_id,
  es.student_id,

  p.full_name AS student_name,
  s.student_number,
  c.name AS class_name,
  r.name AS room_name,

  es.violation_count,
  es.locked_at,
  es.lock_reason,

  COUNT(ev.id) AS recorded_violations,

  MAX(ev.occurred_at) AS last_violation_at

FROM public.exam_sessions es

JOIN public.exams e
  ON e.id = es.exam_id

JOIN public.students s
  ON s.id = es.student_id

JOIN public.profiles p
  ON p.id = s.profile_id

LEFT JOIN public.classes c
  ON c.id = s.class_id

LEFT JOIN public.rooms r
  ON r.id = s.room_id

LEFT JOIN public.exam_violations ev
  ON ev.session_id = es.id

GROUP BY
  es.exam_id,
  e.title,
  es.id,
  es.student_id,
  p.full_name,
  s.student_number,
  c.name,
  r.name,
  es.violation_count,
  es.locked_at,
  es.lock_reason;


-- ============================================================
-- 7. VIEW STATISTIK SOAL
-- ============================================================

CREATE OR REPLACE VIEW public.v_question_bank_summary
WITH (security_invoker = true)
AS
SELECT
  q.subject_id,

  COUNT(*) AS total_questions,

  COUNT(*) FILTER (
    WHERE q.question_type::TEXT = 'multiple_choice'
  ) AS total_multiple_choice,

  COUNT(*) FILTER (
    WHERE q.question_type::TEXT = 'essay'
  ) AS total_essay,

  COUNT(*) FILTER (
    WHERE q.is_active = TRUE
  ) AS active_questions,

  COUNT(*) FILTER (
    WHERE q.is_active = FALSE
  ) AS inactive_questions

FROM public.questions q

GROUP BY q.subject_id;


-- ============================================================
-- 8. BATASI AKSES VIEW
--
-- RLS tabel sumber tetap berlaku karena security_invoker=true.
-- Views tidak memberikan akses lebih luas daripada tabel asal.
-- ============================================================

REVOKE ALL ON public.v_students_overview FROM PUBLIC, anon;
REVOKE ALL ON public.v_exam_participant_summary FROM PUBLIC, anon;
REVOKE ALL ON public.v_exam_live_monitoring FROM PUBLIC, anon;
REVOKE ALL ON public.v_essay_grading_queue FROM PUBLIC, anon;
REVOKE ALL ON public.v_exam_results_overview FROM PUBLIC, anon;
REVOKE ALL ON public.v_exam_violation_summary FROM PUBLIC, anon;
REVOKE ALL ON public.v_question_bank_summary FROM PUBLIC, anon;

GRANT SELECT ON public.v_students_overview TO authenticated;
GRANT SELECT ON public.v_exam_participant_summary TO authenticated;
GRANT SELECT ON public.v_exam_live_monitoring TO authenticated;
GRANT SELECT ON public.v_essay_grading_queue TO authenticated;
GRANT SELECT ON public.v_exam_results_overview TO authenticated;
GRANT SELECT ON public.v_exam_violation_summary TO authenticated;
GRANT SELECT ON public.v_question_bank_summary TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
