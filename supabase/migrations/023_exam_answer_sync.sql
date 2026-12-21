-- ============================================================
-- 023_EXAM_ANSWER_SYNC.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Jawaban sementara disimpan hanya di IndexedDB pada perangkat
-- peserta. Sinkronisasi berkala setiap 20 detik hanya mengirim
-- heartbeat dan metadata koneksi, bukan isi jawaban.
-- Jawaban dikirim ke server satu kali saat peserta mengumpulkan
-- ujian melalui Edge Function exam-submit.
--
-- Tabel session_heartbeats dan fungsi update_exam_heartbeat()
-- telah dibuat pada migration 001 dan 006.
-- ============================================================

DO $$
BEGIN
  RAISE NOTICE
    'Migration 023: temporary answers remain in browser IndexedDB; no answer snapshot table is created.';
END;
$$;

-- ============================================================
-- END OF MIGRATION 023
-- ============================================================
