-- ============================================================
-- 086_EXAM_RUNTIME_SETTINGS
-- Persist the exam runtime controls already exposed by the admin UI.
-- Additive only: no existing rows or tables are deleted.
-- ============================================================

ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS fullscreen_required BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS heartbeat_seconds INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS show_result_immediately BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'exams_heartbeat_seconds_check'
      AND conrelid = 'public.exams'::REGCLASS
  ) THEN
    ALTER TABLE public.exams
      ADD CONSTRAINT exams_heartbeat_seconds_check
      CHECK (heartbeat_seconds BETWEEN 5 AND 120);
  END IF;
END;
$$;

COMMENT ON COLUMN public.exams.fullscreen_required IS
'Whether the participant exam client should require fullscreen mode.';
COMMENT ON COLUMN public.exams.heartbeat_seconds IS
'Heartbeat interval in seconds; recommended default is 20.';
COMMENT ON COLUMN public.exams.show_result_immediately IS
'Whether the participant may see the result immediately after submission.';

-- ============================================================
-- END 086
-- ============================================================
