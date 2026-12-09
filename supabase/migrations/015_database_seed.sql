
-- ============================================================
-- 015_DATABASE_SEED.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Data awal konfigurasi sistem.
--
-- Catatan:
-- Migration ini belum memasukkan tahun ajaran ke tabel
-- academic_years karena struktur kolom tabel tersebut
-- harus dipastikan terlebih dahulu.
-- ============================================================


-- ============================================================
-- 1. TABEL KONFIGURASI SISTEM
-- ============================================================

CREATE TABLE IF NOT EXISTS public.system_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  setting_key VARCHAR(100) NOT NULL UNIQUE,

  setting_value JSONB NOT NULL DEFAULT '{}'::JSONB,

  description TEXT,

  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  updated_by UUID
    REFERENCES public.profiles(id)
    ON DELETE SET NULL
);


-- ============================================================
-- 2. KONFIGURASI IDENTITAS SEKOLAH
-- ============================================================

INSERT INTO public.system_settings (
  setting_key,
  setting_value,
  description
)
VALUES
(
  'school_identity',
  '{
    "school_name": "SMK Muhammadiyah 3 Wates",
    "academic_year": "2026/2027",
    "semester": "Genap",
    "application_name": "CBT ASTS",
    "timezone": "Asia/Jakarta",
    "locale": "id-ID"
  }'::JSONB,
  'Identitas sekolah dan aplikasi CBT ASTS'
),
(
  'exam_defaults',
  '{
    "default_duration_minutes": 90,
    "default_max_violations": 3,
    "heartbeat_interval_seconds": 20,
    "autosave_storage": "IndexedDB",
    "shuffle_questions": true,
    "shuffle_options": true
  }'::JSONB,
  'Pengaturan awal asesmen'
),
(
  'system_preferences',
  '{
    "maintenance_mode": false,
    "allow_student_login": true,
    "allow_staff_login": true,
    "show_school_logo": true,
    "enable_exam_monitoring": true
  }'::JSONB,
  'Preferensi operasional sistem'
)
ON CONFLICT (setting_key)
DO NOTHING;


-- ============================================================
-- 3. INDEKS
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_system_settings_key
ON public.system_settings(setting_key);


-- ============================================================
-- 4. AKTIFKAN RLS
-- ============================================================

ALTER TABLE public.system_settings
ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 5. KEBIJAKAN BACA KONFIGURASI
-- ============================================================

DROP POLICY IF EXISTS system_settings_admin_read
ON public.system_settings;

CREATE POLICY system_settings_admin_read
ON public.system_settings
FOR SELECT
TO authenticated
USING (
  public.current_user_role() = 'admin'
);


-- ============================================================
-- 6. BATASI AKSES LANGSUNG
-- ============================================================

REVOKE ALL ON public.system_settings
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.system_settings
TO authenticated;

GRANT ALL PRIVILEGES ON public.system_settings
TO service_role;


-- ============================================================
-- SELESAI
-- ============================================================
