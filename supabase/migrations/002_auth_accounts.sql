
-- ============================================================
-- CBT ASTS
-- MIGRATION 002: AUTHENTICATION ACCOUNTS
-- SMK MUHAMMADIYAH 3 WATES
-- ============================================================

-- Migration ini menghubungkan username peserta dengan
-- alamat email internal yang digunakan oleh Supabase Auth.
--
-- Peserta tetap login menggunakan username dan password.
-- Email internal tidak perlu ditampilkan kepada peserta.

-- ============================================================
-- 1. AUTH LOGIN ALIASES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.auth_login_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  profile_id UUID NOT NULL UNIQUE
    REFERENCES public.profiles(id)
    ON DELETE CASCADE,

  username_normalized VARCHAR(80) NOT NULL UNIQUE,

  auth_email VARCHAR(255) NOT NULL UNIQUE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT auth_alias_username_lowercase
    CHECK (
      username_normalized = LOWER(BTRIM(username_normalized))
    ),

  CONSTRAINT auth_alias_username_not_empty
    CHECK (LENGTH(username_normalized) > 0),

  CONSTRAINT auth_alias_email_domain
    CHECK (
      auth_email =
      username_normalized || '@students.cbt-asts.invalid'
    )
);

-- ============================================================
-- 2. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_auth_login_aliases_profile
ON public.auth_login_aliases(profile_id);

CREATE INDEX IF NOT EXISTS idx_auth_login_aliases_username
ON public.auth_login_aliases(username_normalized);

-- ============================================================
-- 3. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.auth_login_aliases
ENABLE ROW LEVEL SECURITY;

-- Tidak memberikan akses langsung kepada peserta atau petugas.
-- Pencarian alias login dilakukan melalui Edge Function
-- menggunakan service_role.

REVOKE ALL ON TABLE public.auth_login_aliases
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.auth_login_aliases
TO service_role;

-- ============================================================
-- 4. PROFILES SECURITY
-- ============================================================

-- Data profil hanya boleh dibaca sesuai kebijakan RLS.
-- Perubahan akun dilakukan melalui Edge Functions.

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.profiles
FROM anon, authenticated;

GRANT SELECT
ON TABLE public.profiles
TO authenticated;

-- ============================================================
-- 5. STUDENTS SECURITY
-- ============================================================

-- Peserta tidak boleh mengubah data identitasnya sendiri
-- secara langsung melalui browser.

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.students
FROM anon, authenticated;

GRANT SELECT
ON TABLE public.students
TO authenticated;

-- ============================================================
-- 6. SERVICE ROLE ACCESS
-- ============================================================

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.auth_login_aliases
TO service_role;

-- ============================================================
-- 7. COMMENTS
-- ============================================================

COMMENT ON TABLE public.auth_login_aliases IS
'Alias username peserta untuk proses login melalui Supabase Auth';

COMMENT ON COLUMN public.auth_login_aliases.profile_id IS
'ID profil peserta pada tabel profiles';

COMMENT ON COLUMN public.auth_login_aliases.username_normalized IS
'Username yang sudah dinormalisasi menjadi huruf kecil';

COMMENT ON COLUMN public.auth_login_aliases.auth_email IS
'Email internal untuk autentikasi Supabase, bukan email pribadi peserta';

-- ============================================================
-- END MIGRATION 002
-- ============================================================
