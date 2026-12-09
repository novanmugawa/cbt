
-- ============================================================
-- 012_DATABASE_AUDIT_AND_INTEGRITY.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- 1. Menyediakan pemeriksaan integritas asesmen.
-- 2. Mendeteksi sesi tanpa hasil.
-- 3. Mendeteksi jawaban yang tidak sesuai urutan soal.
-- 4. Mendeteksi hasil yang belum konsisten.
-- 5. Menyediakan ringkasan kondisi database.
--
-- View menggunakan security_invoker agar RLS tabel sumber
-- tetap berlaku untuk pengguna yang menjalankan query.
-- ============================================================


-- ============================================================
-- 1. PEMERIKSAAN SESI TANPA HASIL
-- ============================================================

CREATE OR REPLACE VIEW public.v_audit_sessions_without_results
WITH (security_invoker = true)
AS
SELECT
  es.id AS session_id,
  es.exam_id,
  e.title AS exam_title,
  es.student_id,
  es.status,
  es.submitted_at,
  es.updated_at
FROM public.exam_sessions es
JOIN public.exams e
  ON e.id = es.exam_id
LEFT JOIN public.exam_results er
  ON er.session_id = es.id
WHERE es.status::TEXT IN (
  'submitted',
  'auto_submitted'
)
AND er.id IS NULL;


-- ============================================================
-- 2. PEMERIKSAAN JAWABAN DI LUAR DAFTAR SOAL SESI
-- ============================================================

CREATE OR REPLACE VIEW public.v_audit_answers_without_question_order
WITH (security_invoker = true)
AS
SELECT
  a.id AS answer_id,
  a.session_id,
  a.question_id,
  es.exam_id,
  es.student_id,
  a.updated_at
FROM public.exam_answers a
JOIN public.exam_sessions es
  ON es.id = a.session_id
LEFT JOIN public.exam_question_orders qo
  ON qo.session_id = a.session_id
  AND qo.question_id = a.question_id
WHERE qo.question_id IS NULL;


-- ============================================================
-- 3. PEMERIKSAAN JAWABAN ESAI YANG BELUM DINILAI
-- ============================================================

CREATE OR REPLACE VIEW public.v_audit_ungraded_essays
WITH (security_invoker = true)
AS
SELECT
  a.id AS answer_id,
  a.session_id,
  a.question_id,
  es.exam_id,
  es.student_id,
  q.points AS maximum_points,
  a.awarded_points,
  a.graded_at,
  es.submitted_at
FROM public.exam_answers a
JOIN public.exam_sessions es
  ON es.id = a.session_id
JOIN public.questions q
  ON q.id = a.question_id
WHERE q.question_type::TEXT = 'essay'
  AND es.status::TEXT IN (
    'submitted',
    'auto_submitted'
  )
  AND a.graded_at IS NULL;


-- ============================================================
-- 4. PEMERIKSAAN HASIL NILAI TIDAK KONSISTEN
-- ============================================================

CREATE OR REPLACE VIEW public.v_audit_result_score_mismatch
WITH (security_invoker = true)
AS
SELECT
  er.id AS result_id,
  er.session_id,
  es.exam_id,
  es.student_id,

  er.mcq_score,
  er.essay_score,
  er.total_score,
  er.max_score,

  COALESCE(er.mcq_score, 0)
    + COALESCE(er.essay_score, 0)
    AS calculated_total,

  (
    er.total_score IS DISTINCT FROM
    (
      COALESCE(er.mcq_score, 0)
      + COALESCE(er.essay_score, 0)
    )
  ) AS total_mismatch

FROM public.exam_results er
JOIN public.exam_sessions es
  ON es.id = er.session_id

WHERE er.total_score IS DISTINCT FROM
  (
    COALESCE(er.mcq_score, 0)
    + COALESCE(er.essay_score, 0)
  );


-- ============================================================
-- 5. PEMERIKSAAN SESI MELEBIHI BATAS PELANGGARAN
-- ============================================================

CREATE OR REPLACE VIEW public.v_audit_excessive_violations
WITH (security_invoker = true)
AS
SELECT
  es.id AS session_id,
  es.exam_id,
  e.title AS exam_title,
  es.student_id,
  es.violation_count,
  e.max_violations,
  es.status,
  es.locked_at,
  es.lock_reason
FROM public.exam_sessions es
JOIN public.exams e
  ON e.id = es.exam_id
WHERE es.violation_count > e.max_violations;


-- ============================================================
-- 6. PEMERIKSAAN SESI TANPA URUTAN SOAL
-- ============================================================

CREATE OR REPLACE VIEW public.v_audit_sessions_without_questions
WITH (security_invoker = true)
AS
SELECT
  es.id AS session_id,
  es.exam_id,
  es.student_id,
  es.status,
  es.started_at
FROM public.exam_sessions es
LEFT JOIN public.exam_question_orders qo
  ON qo.session_id = es.id
GROUP BY
  es.id,
  es.exam_id,
  es.student_id,
  es.status,
  es.started_at
HAVING COUNT(qo.question_id) = 0;


-- ============================================================
-- 7. PEMERIKSAAN OPSI SOAL PILIHAN GANDA
-- ============================================================

CREATE OR REPLACE VIEW public.v_audit_invalid_mcq_options
WITH (security_invoker = true)
AS
SELECT
  q.id AS question_id,
  q.subject_id,
  q.question_text,
  COUNT(o.id) AS total_options,
  COUNT(o.id) FILTER (
    WHERE o.is_correct = TRUE
  ) AS correct_options
FROM public.questions q
LEFT JOIN public.question_options o
  ON o.question_id = q.id
WHERE q.question_type::TEXT = 'multiple_choice'
GROUP BY
  q.id,
  q.subject_id,
  q.question_text
HAVING
  COUNT(o.id) < 2
  OR COUNT(o.id) FILTER (
    WHERE o.is_correct = TRUE
  ) <> 1;


-- ============================================================
-- 8. RINGKASAN PEMERIKSAAN DATABASE
-- ============================================================

CREATE OR REPLACE VIEW public.v_database_integrity_summary
WITH (security_invoker = true)
AS
SELECT
  'sessions_without_results'::TEXT AS audit_type,
  COUNT(*)::BIGINT AS issue_count
FROM public.v_audit_sessions_without_results

UNION ALL

SELECT
  'answers_without_question_order',
  COUNT(*)::BIGINT
FROM public.v_audit_answers_without_question_order

UNION ALL

SELECT
  'ungraded_essays',
  COUNT(*)::BIGINT
FROM public.v_audit_ungraded_essays

UNION ALL

SELECT
  'result_score_mismatch',
  COUNT(*)::BIGINT
FROM public.v_audit_result_score_mismatch

UNION ALL

SELECT
  'excessive_violations',
  COUNT(*)::BIGINT
FROM public.v_audit_excessive_violations

UNION ALL

SELECT
  'sessions_without_questions',
  COUNT(*)::BIGINT
FROM public.v_audit_sessions_without_questions

UNION ALL

SELECT
  'invalid_mcq_options',
  COUNT(*)::BIGINT
FROM public.v_audit_invalid_mcq_options;


-- ============================================================
-- 9. HAK AKSES VIEW AUDIT
-- ============================================================

REVOKE ALL ON public.v_audit_sessions_without_results
FROM PUBLIC, anon;

REVOKE ALL ON public.v_audit_answers_without_question_order
FROM PUBLIC, anon;

REVOKE ALL ON public.v_audit_ungraded_essays
FROM PUBLIC, anon;

REVOKE ALL ON public.v_audit_result_score_mismatch
FROM PUBLIC, anon;

REVOKE ALL ON public.v_audit_excessive_violations
FROM PUBLIC, anon;

REVOKE ALL ON public.v_audit_sessions_without_questions
FROM PUBLIC, anon;

REVOKE ALL ON public.v_audit_invalid_mcq_options
FROM PUBLIC, anon;

REVOKE ALL ON public.v_database_integrity_summary
FROM PUBLIC, anon;


GRANT SELECT ON public.v_audit_sessions_without_results
TO authenticated;

GRANT SELECT ON public.v_audit_answers_without_question_order
TO authenticated;

GRANT SELECT ON public.v_audit_ungraded_essays
TO authenticated;

GRANT SELECT ON public.v_audit_result_score_mismatch
TO authenticated;

GRANT SELECT ON public.v_audit_excessive_violations
TO authenticated;

GRANT SELECT ON public.v_audit_sessions_without_questions
TO authenticated;

GRANT SELECT ON public.v_audit_invalid_mcq_options
TO authenticated;

GRANT SELECT ON public.v_database_integrity_summary
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
