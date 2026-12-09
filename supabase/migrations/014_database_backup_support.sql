
-- ============================================================
-- 014_DATABASE_BACKUP_SUPPORT.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- 1. Mencatat riwayat backup database.
-- 2. Mencatat riwayat pemulihan database.
-- 3. Menyediakan informasi status backup untuk admin.
--
-- File backup tidak disimpan di tabel ini.
-- Simpan file backup di lokasi penyimpanan yang aman.
-- ============================================================


-- ============================================================
-- 1. TABEL RIWAYAT BACKUP
-- ============================================================

CREATE TABLE IF NOT EXISTS public.database_backup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  backup_name TEXT NOT NULL,

  backup_type TEXT NOT NULL
    CHECK (
      backup_type IN (
        'manual',
        'scheduled',
        'pre_exam',
        'post_exam'
      )
    ),

  storage_location TEXT,

  file_size_bytes BIGINT
    CHECK (
      file_size_bytes IS NULL
      OR file_size_bytes >= 0
    ),

  backup_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (
      backup_status IN (
        'pending',
        'running',
        'completed',
        'failed'
      )
    ),

  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  completed_at TIMESTAMPTZ,

  checksum TEXT,

  notes TEXT,

  created_by UUID
    REFERENCES public.profiles(id)
    ON DELETE SET NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT backup_completed_after_started
    CHECK (
      completed_at IS NULL
      OR completed_at >= started_at
    )
);


-- ============================================================
-- 2. TABEL RIWAYAT PEMULIHAN
-- ============================================================

CREATE TABLE IF NOT EXISTS public.database_restore_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  backup_id UUID
    REFERENCES public.database_backup_logs(id)
    ON DELETE SET NULL,

  restore_name TEXT NOT NULL,

  restore_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (
      restore_status IN (
        'pending',
        'running',
        'completed',
        'failed'
      )
    ),

  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  completed_at TIMESTAMPTZ,

  restored_by UUID
    REFERENCES public.profiles(id)
    ON DELETE SET NULL,

  notes TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT restore_completed_after_started
    CHECK (
      completed_at IS NULL
      OR completed_at >= started_at
    )
);


-- ============================================================
-- 3. INDEKS
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_backup_logs_created_at
ON public.database_backup_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_backup_logs_status
ON public.database_backup_logs(backup_status);

CREATE INDEX IF NOT EXISTS idx_restore_logs_created_at
ON public.database_restore_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_restore_logs_backup_id
ON public.database_restore_logs(backup_id);


-- ============================================================
-- 4. AKTIFKAN RLS
-- ============================================================

ALTER TABLE public.database_backup_logs
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.database_restore_logs
ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 5. KEBIJAKAN ADMIN
-- ============================================================

DROP POLICY IF EXISTS backup_logs_admin_read
ON public.database_backup_logs;

CREATE POLICY backup_logs_admin_read
ON public.database_backup_logs
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'admin'
);


DROP POLICY IF EXISTS restore_logs_admin_read
ON public.database_restore_logs;

CREATE POLICY restore_logs_admin_read
ON public.database_restore_logs
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'admin'
);


-- ============================================================
-- 6. BATASI HAK AKSES
-- ============================================================

REVOKE ALL ON public.database_backup_logs
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON public.database_restore_logs
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.database_backup_logs
TO authenticated;

GRANT SELECT ON public.database_restore_logs
TO authenticated;

GRANT ALL PRIVILEGES ON public.database_backup_logs
TO service_role;

GRANT ALL PRIVILEGES ON public.database_restore_logs
TO service_role;


-- ============================================================
-- 7. SELESAI
-- ============================================================
