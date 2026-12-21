
-- ============================================================
-- 011_DATABASE_PERMISSIONS.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Tujuan:
-- 1. Membatasi akses anon.
-- 2. Membatasi akses langsung ke tabel sensitif.
-- 3. Mengatur akses authenticated.
-- 4. Menyiapkan akses service_role untuk Edge Functions.
--
-- Catatan:
-- Migration ini harus diaudit bersama migration 001-010.
-- Jangan dijalankan sebelum audit hak akses dan RLS selesai.
-- ============================================================


-- ============================================================
-- 1. BATASI AKSES SCHEMA PUBLIC
-- ============================================================

REVOKE ALL ON SCHEMA public FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


-- ============================================================
-- 2. CABUT AKSES ANON KE SELURUH TABEL
-- ============================================================

REVOKE ALL PRIVILEGES
ON ALL TABLES IN SCHEMA public
FROM anon;


-- ============================================================
-- 3. CABUT AKSES TULIS LANGSUNG DARI AUTHENTICATED
--
-- Semua operasi tulis dilakukan melalui Edge Functions.
-- ============================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON ALL TABLES IN SCHEMA public
FROM authenticated;


-- ============================================================
-- 4. BERIKAN AKSES BACA TABEL
--
-- RLS tetap menjadi lapisan pembatasan data.
-- ============================================================

GRANT SELECT
ON ALL TABLES IN SCHEMA public
TO authenticated;


-- ============================================================
-- 5. SERVICE ROLE UNTUK EDGE FUNCTIONS
-- ============================================================

GRANT ALL PRIVILEGES
ON ALL TABLES IN SCHEMA public
TO service_role;


-- ============================================================
-- 6. PENGATURAN SEQUENCE
-- ============================================================

REVOKE ALL PRIVILEGES
ON ALL SEQUENCES IN SCHEMA public
FROM anon, authenticated;

GRANT ALL PRIVILEGES
ON ALL SEQUENCES IN SCHEMA public
TO service_role;


-- ============================================================
-- 7. DEFAULT PRIVILEGES UNTUK TABEL BARU
--
-- Tabel baru tidak otomatis terbuka untuk anon.
-- ============================================================

ALTER DEFAULT PRIVILEGES IN SCHEMA public
REVOKE ALL ON TABLES FROM PUBLIC;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
REVOKE ALL ON TABLES FROM anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
GRANT SELECT ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
GRANT ALL ON TABLES TO service_role;


-- ============================================================
-- 8. DEFAULT PRIVILEGES UNTUK SEQUENCE BARU
-- ============================================================

ALTER DEFAULT PRIVILEGES IN SCHEMA public
REVOKE ALL ON SEQUENCES FROM PUBLIC;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
REVOKE ALL ON SEQUENCES FROM anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
GRANT ALL ON SEQUENCES TO service_role;


-- ============================================================
-- 9. BATASI EKSEKUSI FUNCTION SECARA DEFAULT
-- ============================================================

ALTER DEFAULT PRIVILEGES IN SCHEMA public
REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
REVOKE EXECUTE ON FUNCTIONS FROM anon;


-- ============================================================
-- 10. PASTIKAN FUNCTION RPC SENSITIF
-- HANYA DAPAT DIPANGGIL SERVICE ROLE
-- ============================================================

REVOKE ALL ON FUNCTION
public.submit_exam_answers_atomic(UUID, JSONB, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.submit_exam_answers_atomic(UUID, JSONB, TEXT)
TO service_role;


REVOKE ALL ON FUNCTION
public.grade_essay_answer_atomic(UUID, NUMERIC, TEXT, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.grade_essay_answer_atomic(UUID, NUMERIC, TEXT, UUID)
TO service_role;


REVOKE ALL ON FUNCTION
public.update_exam_heartbeat(UUID, TEXT, JSONB)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.update_exam_heartbeat(UUID, TEXT, JSONB)
TO service_role;


REVOKE ALL ON FUNCTION
public.record_exam_violation(UUID, TEXT, JSONB)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.record_exam_violation(UUID, TEXT, JSONB)
TO service_role;


REVOKE ALL ON FUNCTION
public.get_exam_monitoring_summary(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_monitoring_summary(UUID)
TO service_role;


-- ============================================================
-- 11. SELESAI
-- ============================================================
