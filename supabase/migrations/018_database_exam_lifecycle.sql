
-- ============================================================
-- 018_DATABASE_EXAM_LIFECYCLE.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Mengatur transisi status asesmen.
--
-- Status:
-- draft -> published -> ongoing -> completed -> archived
--
-- Catatan:
-- Status dikendalikan oleh fungsi server.
-- Jangan memberikan akses langsung kepada peserta.
-- ============================================================


-- ============================================================
-- 1. FUNCTION VALIDASI TRANSISI STATUS
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_exam_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  -- Tidak ada perubahan status.
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  -- Draft hanya dapat dipublikasikan atau diarsipkan.
  IF OLD.status::TEXT = 'draft'
     AND NEW.status::TEXT IN ('published', 'archived') THEN
    RETURN NEW;
  END IF;

  -- Published dapat dimulai atau dikembalikan ke draft.
  IF OLD.status::TEXT = 'published'
     AND NEW.status::TEXT IN ('ongoing', 'draft', 'archived') THEN
    RETURN NEW;
  END IF;

  -- Ongoing dapat diselesaikan.
  IF OLD.status::TEXT = 'ongoing'
     AND NEW.status::TEXT IN ('completed') THEN
    RETURN NEW;
  END IF;

  -- Completed hanya dapat diarsipkan.
  IF OLD.status::TEXT = 'completed'
     AND NEW.status::TEXT = 'archived' THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION
    'Transisi status asesmen tidak diizinkan: % -> %',
    OLD.status,
    NEW.status;
END;
$$;

REVOKE ALL ON FUNCTION
public.validate_exam_status_transition()
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 2. TRIGGER VALIDASI STATUS ASESMEN
-- ============================================================

DROP TRIGGER IF EXISTS trg_validate_exam_status
ON public.exams;

CREATE TRIGGER trg_validate_exam_status
BEFORE UPDATE OF status
ON public.exams
FOR EACH ROW
EXECUTE FUNCTION public.validate_exam_status_transition();


-- ============================================================
-- 3. FUNCTION MENGUBAH STATUS ASESMEN
-- ============================================================

CREATE OR REPLACE FUNCTION public.change_exam_status(
  p_exam_id UUID,
  p_new_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exam public.exams%ROWTYPE;
  v_new_status TEXT;
  v_active_sessions BIGINT;
BEGIN
  -- Hanya admin yang boleh mengubah siklus asesmen.
  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  IF p_new_status NOT IN (
    'draft',
    'published',
    'ongoing',
    'completed',
    'archived'
  ) THEN
    RAISE EXCEPTION 'Status asesmen tidak valid.';
  END IF;

  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = p_exam_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asesmen tidak ditemukan.';
  END IF;

  v_new_status := p_new_status;

  -- Periksa konfigurasi sebelum publikasi.
  IF v_new_status = 'published' THEN
    IF v_exam.duration_minutes <= 0 THEN
      RAISE EXCEPTION 'Durasi asesmen belum valid.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.exam_assignments ea
      WHERE ea.exam_id = p_exam_id
        AND ea.is_eligible = TRUE
    ) THEN
      RAISE EXCEPTION 'Belum ada peserta yang ditugaskan.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.questions q
      WHERE q.subject_id = v_exam.subject_id
        AND q.is_active = TRUE
    ) THEN
      RAISE EXCEPTION 'Bank soal untuk mata pelajaran ini kosong.';
    END IF;
  END IF;

  -- Periksa sesi aktif sebelum menyelesaikan asesmen.
  IF v_new_status = 'completed' THEN
    SELECT COUNT(*)
    INTO v_active_sessions
    FROM public.exam_sessions es
    WHERE es.exam_id = p_exam_id
      AND es.status::TEXT IN ('in_progress', 'locked');

    IF v_active_sessions > 0 THEN
      RAISE EXCEPTION
        'Masih terdapat % sesi peserta yang belum selesai.',
        v_active_sessions;
    END IF;
  END IF;

  -- Perubahan status.
  UPDATE public.exams
  SET
    status = v_new_status,
    updated_at = NOW()
  WHERE id = p_exam_id;

  -- Catat aktivitas.
  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  VALUES (
    auth.uid(),
    'CHANGE_EXAM_STATUS',
    'exams',
    p_exam_id,
    jsonb_build_object(
      'old_status', v_exam.status::TEXT,
      'new_status', v_new_status
    ),
    NOW()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'exam_id', p_exam_id,
    'old_status', v_exam.status::TEXT,
    'new_status', v_new_status
  );
END;
$$;


REVOKE ALL ON FUNCTION
public.change_exam_status(UUID, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.change_exam_status(UUID, TEXT)
TO authenticated;


-- ============================================================
-- 4. VIEW RINGKASAN SIKLUS ASESMEN
-- ============================================================

CREATE OR REPLACE VIEW public.v_exam_lifecycle_overview
WITH (security_invoker = true)
AS
SELECT
  e.id AS exam_id,
  e.title,
  e.status::TEXT AS exam_status,
  e.starts_at,
  e.ends_at,
  e.duration_minutes,

  COUNT(DISTINCT ea.student_id)
    FILTER (WHERE ea.is_eligible = TRUE)
    AS eligible_participants,

  COUNT(DISTINCT es.id)
    FILTER (WHERE es.status::TEXT = 'in_progress')
    AS active_sessions,

  COUNT(DISTINCT es.id)
    FILTER (
      WHERE es.status::TEXT IN ('submitted', 'auto_submitted')
    )
    AS completed_sessions,

  CASE
    WHEN e.status::TEXT = 'draft'
      THEN 'PREPARATION'

    WHEN e.status::TEXT = 'published'
      THEN 'READY'

    WHEN e.status::TEXT = 'ongoing'
      THEN 'RUNNING'

    WHEN e.status::TEXT = 'completed'
      THEN 'FINISHED'

    WHEN e.status::TEXT = 'archived'
      THEN 'ARCHIVED'

    ELSE 'UNKNOWN'
  END AS lifecycle_stage

FROM public.exams e

LEFT JOIN public.exam_assignments ea
  ON ea.exam_id = e.id

LEFT JOIN public.exam_sessions es
  ON es.exam_id = e.id

GROUP BY
  e.id,
  e.title,
  e.status,
  e.starts_at,
  e.ends_at,
  e.duration_minutes;


-- ============================================================
-- 5. HAK AKSES VIEW
-- ============================================================

REVOKE ALL ON public.v_exam_lifecycle_overview
FROM PUBLIC, anon;

GRANT SELECT ON public.v_exam_lifecycle_overview
TO authenticated;


-- ============================================================
-- SELESAI
-- ============================================================
