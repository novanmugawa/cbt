
-- ============================================================
-- 010_DATABASE_TRIGGERS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- 1. Otomatis memperbarui updated_at.
-- 2. Mencatat perubahan data penting.
-- 3. Menjaga konsistensi audit database.
--
-- Catatan:
-- Trigger audit hanya mencatat operasi UPDATE.
-- Perubahan melalui service_role tetap dapat dicatat.
-- ============================================================


-- ============================================================
-- 1. FUNCTION OTOMATIS UPDATED_AT
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_updated_at()
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 2. PASANG TRIGGER UPDATED_AT
-- ============================================================

DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'profiles',
    'students',
    'exams',
    'questions',
    'exam_sessions',
    'exam_answers',
    'exam_results'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables
  LOOP
    EXECUTE FORMAT(
      'DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I',
      v_table,
      v_table
    );

    EXECUTE FORMAT(
      'CREATE TRIGGER trg_%I_updated_at
       BEFORE UPDATE ON public.%I
       FOR EACH ROW
       EXECUTE FUNCTION public.set_updated_at()',
      v_table,
      v_table
    );
  END LOOP;
END;
$$;


-- ============================================================
-- 3. FUNCTION AUDIT UPDATE
-- ============================================================

CREATE OR REPLACE FUNCTION public.audit_sensitive_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID;
  v_entity_id UUID;
BEGIN
  v_actor := auth.uid();

  v_entity_id := NULL;

  IF TG_TABLE_NAME = 'exams' THEN
    v_entity_id := NEW.id;

  ELSIF TG_TABLE_NAME = 'questions' THEN
    v_entity_id := NEW.id;

  ELSIF TG_TABLE_NAME = 'exam_sessions' THEN
    v_entity_id := NEW.id;

  ELSIF TG_TABLE_NAME = 'exam_results' THEN
    v_entity_id := NEW.id;

  END IF;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_table,
    entity_id,
    details,
    created_at
  )
  VALUES (
    v_actor,
    'UPDATE',
    TG_TABLE_NAME,
    v_entity_id,
    jsonb_build_object(
      'operation', TG_OP,
      'table', TG_TABLE_NAME,
      'changed_at', NOW(),
      'database_user', CURRENT_USER
    ),
    NOW()
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_sensitive_update()
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 4. PASANG AUDIT TRIGGER
-- ============================================================

DROP TRIGGER IF EXISTS trg_audit_exams
ON public.exams;

CREATE TRIGGER trg_audit_exams
AFTER UPDATE ON public.exams
FOR EACH ROW
WHEN (OLD IS DISTINCT FROM NEW)
EXECUTE FUNCTION public.audit_sensitive_update();


DROP TRIGGER IF EXISTS trg_audit_questions
ON public.questions;

CREATE TRIGGER trg_audit_questions
AFTER UPDATE ON public.questions
FOR EACH ROW
WHEN (OLD IS DISTINCT FROM NEW)
EXECUTE FUNCTION public.audit_sensitive_update();


DROP TRIGGER IF EXISTS trg_audit_exam_sessions
ON public.exam_sessions;

CREATE TRIGGER trg_audit_exam_sessions
AFTER UPDATE ON public.exam_sessions
FOR EACH ROW
WHEN (OLD IS DISTINCT FROM NEW)
EXECUTE FUNCTION public.audit_sensitive_update();


DROP TRIGGER IF EXISTS trg_audit_exam_results
ON public.exam_results;

CREATE TRIGGER trg_audit_exam_results
AFTER UPDATE ON public.exam_results
FOR EACH ROW
WHEN (OLD IS DISTINCT FROM NEW)
EXECUTE FUNCTION public.audit_sensitive_update();


-- ============================================================
-- 5. FUNCTION MENCEGAH PERUBAHAN JAWABAN SETELAH SUBMIT
-- ============================================================

CREATE OR REPLACE FUNCTION public.prevent_answer_change_after_submit()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $
DECLARE
  v_status TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT status::TEXT
    INTO v_status
    FROM public.exam_sessions
    WHERE id = OLD.session_id;

    IF v_status IN ('submitted', 'auto_submitted', 'expired') THEN
      RAISE EXCEPTION
        'Jawaban yang sudah dikumpulkan tidak dapat dihapus.';
    END IF;

    RETURN OLD;
  END IF;

  SELECT status::TEXT
  INTO v_status
  FROM public.exam_sessions
  WHERE id = NEW.session_id;

  IF v_status IN ('submitted', 'auto_submitted', 'expired') THEN
    -- Setelah pengumpulan, peserta tidak boleh mengubah isi jawaban.
    -- Guru tetap boleh mengubah kolom penilaian esai.
    IF NEW.session_id IS DISTINCT FROM OLD.session_id
       OR NEW.question_id IS DISTINCT FROM OLD.question_id
       OR NEW.answer_data IS DISTINCT FROM OLD.answer_data
       OR NEW.is_doubtful IS DISTINCT FROM OLD.is_doubtful
       OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
      RAISE EXCEPTION
        'Isi jawaban yang sudah dikumpulkan tidak dapat diubah.';
    END IF;
  END IF;

  RETURN NEW;
END;
$;

REVOKE ALL ON FUNCTION public.prevent_answer_change_after_submit()
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 6. PASANG TRIGGER PERLINDUNGAN JAWABAN
-- ============================================================

DROP TRIGGER IF EXISTS trg_prevent_answer_update_after_submit
ON public.exam_answers;

CREATE TRIGGER trg_prevent_answer_update_after_submit
BEFORE UPDATE OR DELETE ON public.exam_answers
FOR EACH ROW
EXECUTE FUNCTION public.prevent_answer_change_after_submit();


-- ============================================================
-- 7. SELESAI
-- ============================================================
