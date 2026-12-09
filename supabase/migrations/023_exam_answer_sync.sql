
-- ============================================================
-- 023_EXAM_ANSWER_SYNC.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Fitur:
-- 1. Menyimpan snapshot jawaban sementara.
-- 2. Sinkronisasi berkala setiap 20 detik.
-- 3. Mencegah sinkronisasi sesi yang tidak valid.
-- 4. Mendukung pemulihan setelah koneksi terputus.
-- 5. Tidak memasukkan jawaban ke exam_answers.
--
-- Jawaban final tetap diproses saat peserta mengumpulkan ujian.
-- ============================================================


-- ============================================================
-- 1. TABEL SNAPSHOT JAWABAN SEMENTARA
-- ============================================================

CREATE TABLE IF NOT EXISTS public.exam_answer_sync (
  session_id UUID PRIMARY KEY
    REFERENCES public.exam_sessions(id)
    ON DELETE CASCADE,

  answer_snapshot JSONB NOT NULL DEFAULT '[]'::JSONB,

  sync_version BIGINT NOT NULL DEFAULT 0,

  client_saved_at TIMESTAMPTZ,

  server_synced_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW(),

  created_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW(),

  updated_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW(),

  CONSTRAINT exam_answer_sync_snapshot_array
    CHECK (jsonb_typeof(answer_snapshot) = 'array'),

  CONSTRAINT exam_answer_sync_version_positive
    CHECK (sync_version >= 0)
);


-- ============================================================
-- 2. INDEX
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_exam_answer_sync_server_time
ON public.exam_answer_sync (server_synced_at);


-- ============================================================
-- 3. AKTIFKAN RLS
-- ============================================================

ALTER TABLE public.exam_answer_sync
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.exam_answer_sync
FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.exam_answer_sync
TO service_role;


-- ============================================================
-- 4. FUNCTION SINKRONISASI JAWABAN
-- ============================================================

CREATE OR REPLACE FUNCTION public.sync_exam_answer_snapshot(
  p_session_id UUID,
  p_answers JSONB,
  p_sync_version BIGINT,
  p_client_saved_at TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_exam public.exams%ROWTYPE;

  v_question_count INTEGER;
  v_answer_count INTEGER;

  v_current_version BIGINT;
  v_server_time TIMESTAMPTZ;
BEGIN

  v_server_time := NOW();

  -- Validasi format.
  IF p_answers IS NULL
     OR jsonb_typeof(p_answers) <> 'array' THEN
    RAISE EXCEPTION 'Format snapshot jawaban tidak valid.';
  END IF;

  IF p_sync_version IS NULL OR p_sync_version <= 0 THEN
    RAISE EXCEPTION 'Versi sinkronisasi tidak valid.';
  END IF;

  -- Batasi ukuran snapshot agar tidak membebani database.
  IF pg_column_size(p_answers) > 1048576 THEN
    RAISE EXCEPTION 'Ukuran snapshot melebihi 1 MB.';
  END IF;

  -- Kunci sesi.
  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  IF v_session.status::TEXT <> 'in_progress' THEN
    RAISE EXCEPTION 'Sesi tidak dalam status pengerjaan.';
  END IF;

  IF v_session.deadline_at IS NULL
     OR v_session.deadline_at <= v_server_time THEN
    RAISE EXCEPTION 'Waktu asesmen telah berakhir.';
  END IF;

  -- Ambil asesmen.
  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE id = v_session.exam_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asesmen tidak ditemukan.';
  END IF;

  -- Setiap jawaban harus berbentuk objek.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE jsonb_typeof(item) <> 'object'
  ) THEN
    RAISE EXCEPTION 'Format salah satu jawaban tidak valid.';
  END IF;

  -- Setiap jawaban harus mempunyai questionId.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE NULLIF(item->>'questionId', '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Terdapat jawaban tanpa questionId.';
  END IF;

  -- Tidak boleh ada questionId ganda.
  IF EXISTS (
    SELECT item->>'questionId'
    FROM jsonb_array_elements(p_answers) AS item
    GROUP BY item->>'questionId'
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Terdapat questionId duplikat.';
  END IF;

  -- Semua soal harus merupakan soal milik sesi.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.exam_question_orders eqo
      WHERE eqo.session_id = p_session_id
        AND eqo.question_id =
          (item->>'questionId')::UUID
    )
  ) THEN
    RAISE EXCEPTION 'Snapshot berisi soal di luar sesi.';
  END IF;

  -- Validasi pilihan jawaban untuk soal pilihan ganda.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    JOIN public.questions q
      ON q.id = (item->>'questionId')::UUID
    WHERE q.question_type::TEXT = 'multiple_choice'
      AND item->'answer' IS NOT NULL
      AND item->'answer' <> 'null'::JSONB
      AND (
        jsonb_typeof(item->'answer') <> 'object'
        OR NOT EXISTS (
          SELECT 1
          FROM public.exam_option_orders eoo
          WHERE eoo.session_id = p_session_id
            AND eoo.question_id = q.id
            AND eoo.option_id =
              NULLIF(
                item->'answer'->>'optionId',
                ''
              )::UUID
        )
      )
  ) THEN
    RAISE EXCEPTION 'Pilihan jawaban tidak valid.';
  END IF;

  -- Validasi jawaban esai.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    JOIN public.questions q
      ON q.id = (item->>'questionId')::UUID
    WHERE q.question_type::TEXT = 'essay'
      AND item->'answer' IS NOT NULL
      AND item->'answer' <> 'null'::JSONB
      AND jsonb_typeof(item->'answer') <> 'string'
  ) THEN
    RAISE EXCEPTION 'Format jawaban esai tidak valid.';
  END IF;

  -- Baca versi sinkronisasi terakhir.
  SELECT sync_version
  INTO v_current_version
  FROM public.exam_answer_sync
  WHERE session_id = p_session_id
  FOR UPDATE;

  v_current_version := COALESCE(v_current_version, 0);

  -- Tolak snapshot lama.
  IF p_sync_version <= v_current_version THEN
    RETURN jsonb_build_object(
      'success', TRUE,
      'accepted', FALSE,
      'reason', 'STALE_VERSION',
      'current_version', v_current_version,
      'server_time', v_server_time
    );
  END IF;

  -- Hitung soal yang tersimpan dalam snapshot.
  v_answer_count := jsonb_array_length(p_answers);

  SELECT COUNT(*)
  INTO v_question_count
  FROM public.exam_question_orders
  WHERE session_id = p_session_id;

  -- Simpan snapshot sementara.
  INSERT INTO public.exam_answer_sync (
    session_id,
    answer_snapshot,
    sync_version,
    client_saved_at,
    server_synced_at,
    updated_at
  )
  VALUES (
    p_session_id,
    p_answers,
    p_sync_version,
    p_client_saved_at,
    v_server_time,
    v_server_time
  )
  ON CONFLICT (session_id)
  DO UPDATE SET
    answer_snapshot = EXCLUDED.answer_snapshot,
    sync_version = EXCLUDED.sync_version,
    client_saved_at = EXCLUDED.client_saved_at,
    server_synced_at = EXCLUDED.server_synced_at,
    updated_at = EXCLUDED.updated_at;

  -- Perbarui heartbeat sesi.
  UPDATE public.exam_sessions
  SET
    last_heartbeat_at = v_server_time,
    updated_at = v_server_time
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'accepted', TRUE,
    'session_id', p_session_id,
    'sync_version', p_sync_version,
    'saved_answers', v_answer_count,
    'total_questions', v_question_count,
    'server_synced_at', v_server_time
  );

END;
$$;


-- ============================================================
-- 5. FUNCTION MENGAMBIL SNAPSHOT UNTUK PEMULIHAN
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_exam_answer_snapshot(
  p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_snapshot public.exam_answer_sync%ROWTYPE;
BEGIN

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi asesmen tidak ditemukan.';
  END IF;

  IF v_session.status::TEXT NOT IN (
    'in_progress',
    'locked',
    'expired',
    'submitted',
    'auto_submitted'
  ) THEN
    RAISE EXCEPTION 'Snapshot tidak tersedia.';
  END IF;

  SELECT *
  INTO v_snapshot
  FROM public.exam_answer_sync
  WHERE session_id = p_session_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', TRUE,
      'has_snapshot', FALSE,
      'answers', '[]'::JSONB,
      'sync_version', 0
    );
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'has_snapshot', TRUE,
    'answers', v_snapshot.answer_snapshot,
    'sync_version', v_snapshot.sync_version,
    'server_synced_at', v_snapshot.server_synced_at
  );

END;
$$;


-- ============================================================
-- 6. BATASI AKSES FUNCTION
-- ============================================================

REVOKE ALL ON FUNCTION
public.sync_exam_answer_snapshot(
  UUID,
  JSONB,
  BIGINT,
  TIMESTAMPTZ
)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.get_exam_answer_snapshot(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.sync_exam_answer_snapshot(
  UUID,
  JSONB,
  BIGINT,
  TIMESTAMPTZ
)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.get_exam_answer_snapshot(UUID)
TO service_role;


-- ============================================================
-- 7. SELESAI
-- ============================================================
