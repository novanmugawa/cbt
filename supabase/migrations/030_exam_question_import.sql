
-- ============================================================
-- 030_EXAM_QUESTION_IMPORT.SQL
-- CBT ASTS - SMK Muhammadiyah 3 Wates
--
-- Struktur staging untuk impor bank soal.
-- Mendukung proses impor Excel, Word, dan TXT
-- melalui backend.
-- ============================================================


-- ============================================================
-- 1. TABEL BATCH IMPOR
-- ============================================================

CREATE TABLE IF NOT EXISTS public.exam_question_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    subject_id UUID NOT NULL
        REFERENCES public.subjects(id)
        ON DELETE RESTRICT,

    created_by UUID NOT NULL
        REFERENCES public.profiles(id)
        ON DELETE RESTRICT,

    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'uploaded'
        CHECK (
            status IN (
                'uploaded',
                'processing',
                'completed',
                'completed_with_errors',
                'failed',
                'cancelled'
            )
        ),

    total_rows INTEGER NOT NULL DEFAULT 0,
    valid_rows INTEGER NOT NULL DEFAULT 0,
    invalid_rows INTEGER NOT NULL DEFAULT 0,
    imported_rows INTEGER NOT NULL DEFAULT 0,

    processing_started_at TIMESTAMPTZ,
    processing_finished_at TIMESTAMPTZ,

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT exam_question_import_file_name_not_empty
        CHECK (length(trim(file_name)) > 0),

    CONSTRAINT exam_question_import_file_type_valid
        CHECK (
            lower(file_type) IN (
                'xlsx',
                'xls',
                'docx',
                'txt'
            )
        ),

    CONSTRAINT exam_question_import_counts_nonnegative
        CHECK (
            total_rows >= 0
            AND valid_rows >= 0
            AND invalid_rows >= 0
            AND imported_rows >= 0
        )
);


-- ============================================================
-- 2. TABEL BARIS SOAL SEMENTARA
-- ============================================================

CREATE TABLE IF NOT EXISTS public.exam_question_import_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    batch_id UUID NOT NULL
        REFERENCES public.exam_question_import_batches(id)
        ON DELETE CASCADE,

    row_number INTEGER NOT NULL,

    raw_data JSONB NOT NULL DEFAULT '{}'::JSONB,

    normalized_data JSONB,

    validation_errors JSONB NOT NULL DEFAULT '[]'::JSONB,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'valid',
                'invalid',
                'imported',
                'failed'
            )
        ),

    question_id UUID
        REFERENCES public.questions(id)
        ON DELETE SET NULL,

    imported_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT exam_question_import_row_positive
        CHECK (row_number > 0),

    CONSTRAINT exam_question_import_batch_row_unique
        UNIQUE (batch_id, row_number),

    CONSTRAINT exam_question_import_errors_array
        CHECK (
            jsonb_typeof(validation_errors) = 'array'
        ),

    CONSTRAINT exam_question_import_raw_object
        CHECK (
            jsonb_typeof(raw_data) = 'object'
        ),

    CONSTRAINT exam_question_import_normalized_object
        CHECK (
            normalized_data IS NULL
            OR jsonb_typeof(normalized_data) = 'object'
        )
);


-- ============================================================
-- 3. INDEX
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_question_import_batches_subject
ON public.exam_question_import_batches (
    subject_id,
    created_at DESC
);

CREATE INDEX IF NOT EXISTS idx_question_import_batches_status
ON public.exam_question_import_batches (
    status,
    created_at DESC
);

CREATE INDEX IF NOT EXISTS idx_question_import_items_batch
ON public.exam_question_import_items (
    batch_id,
    row_number
);

CREATE INDEX IF NOT EXISTS idx_question_import_items_status
ON public.exam_question_import_items (
    batch_id,
    status
);

CREATE INDEX IF NOT EXISTS idx_question_import_items_question
ON public.exam_question_import_items (
    question_id
);


-- ============================================================
-- 4. ENABLE ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.exam_question_import_batches
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.exam_question_import_items
ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 5. BATASI AKSES LANGSUNG
-- ============================================================

REVOKE ALL ON TABLE
    public.exam_question_import_batches,
    public.exam_question_import_items
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
    public.exam_question_import_batches,
    public.exam_question_import_items
TO service_role;


-- ============================================================
-- 6. DOKUMENTASI STRUKTUR
-- ============================================================

COMMENT ON TABLE public.exam_question_import_batches IS
'Batch proses impor bank soal CBT ASTS.';

COMMENT ON TABLE public.exam_question_import_items IS
'Penampungan sementara setiap baris soal sebelum dimasukkan ke bank soal utama.';

COMMENT ON COLUMN public.exam_question_import_items.raw_data IS
'Data asli hasil pembacaan file impor.';

COMMENT ON COLUMN public.exam_question_import_items.normalized_data IS
'Data soal yang sudah dinormalisasi oleh backend.';

COMMENT ON COLUMN public.exam_question_import_items.validation_errors IS
'Daftar kesalahan validasi dalam format JSON array.';

COMMENT ON COLUMN public.exam_question_import_items.question_id IS
'ID soal pada bank soal utama setelah proses impor berhasil.';


-- ============================================================
-- SELESAI
-- ============================================================
