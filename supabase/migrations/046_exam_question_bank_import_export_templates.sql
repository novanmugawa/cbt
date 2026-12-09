
-- =========================================================
-- 046 EXAM QUESTION BANK IMPORT / EXPORT TEMPLATES
-- CBT ASTS - SMK Muhammadiyah 3 Wates
-- =========================================================

-- Tabel penyimpanan definisi template impor/ekspor.
CREATE TABLE IF NOT EXISTS
public.exam_question_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    template_code VARCHAR(50) NOT NULL UNIQUE,
    template_name VARCHAR(150) NOT NULL,

    template_type VARCHAR(20) NOT NULL
        CHECK (template_type IN ('import', 'export', 'both')),

    file_format VARCHAR(20) NOT NULL
        CHECK (file_format IN ('xlsx', 'csv')),

    version VARCHAR(20) NOT NULL DEFAULT '1.0',

    description TEXT,

    column_definitions JSONB NOT NULL DEFAULT '[]'::JSONB,

    example_data JSONB NOT NULL DEFAULT '[]'::JSONB,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS
idx_exam_question_templates_active
ON public.exam_question_templates (is_active);

CREATE INDEX IF NOT EXISTS
idx_exam_question_templates_type
ON public.exam_question_templates (template_type);

ALTER TABLE public.exam_question_templates
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.exam_question_templates
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.exam_question_templates
TO service_role;

-- =========================================================
-- TEMPLATE KOLOM BANK SOAL
-- =========================================================

INSERT INTO public.exam_question_templates (
    template_code,
    template_name,
    template_type,
    file_format,
    version,
    description,
    column_definitions,
    example_data
)
VALUES
(
    'CBT_ASTS_QUESTION_V1',
    'Template Bank Soal CBT ASTS',
    'both',
    'xlsx',
    '1.0',
    'Template standar impor dan ekspor bank soal pilihan ganda dan esai.',

    '[
        {
            "key": "subject_id",
            "label": "ID Mata Pelajaran",
            "required": true,
            "type": "uuid"
        },
        {
            "key": "question_type",
            "label": "Jenis Soal",
            "required": true,
            "type": "enum",
            "allowed": ["multiple_choice", "essay"]
        },
        {
            "key": "question_text",
            "label": "Pertanyaan",
            "required": true,
            "type": "text"
        },
        {
            "key": "question_media",
            "label": "Media Soal JSON",
            "required": false,
            "type": "json"
        },
        {
            "key": "points",
            "label": "Bobot Nilai",
            "required": true,
            "type": "number"
        },
        {
            "key": "explanation",
            "label": "Pembahasan",
            "required": false,
            "type": "text"
        },
        {
            "key": "option_a",
            "label": "Pilihan A",
            "required": false,
            "type": "text"
        },
        {
            "key": "option_b",
            "label": "Pilihan B",
            "required": false,
            "type": "text"
        },
        {
            "key": "option_c",
            "label": "Pilihan C",
            "required": false,
            "type": "text"
        },
        {
            "key": "option_d",
            "label": "Pilihan D",
            "required": false,
            "type": "text"
        },
        {
            "key": "option_e",
            "label": "Pilihan E",
            "required": false,
            "type": "text"
        },
        {
            "key": "correct_answer",
            "label": "Kunci Jawaban",
            "required": false,
            "type": "enum",
            "allowed": ["A", "B", "C", "D", "E"]
        },
        {
            "key": "essay_rubric",
            "label": "Rubrik Penilaian JSON",
            "required": false,
            "type": "json"
        }
    ]'::JSONB,

    '[
        {
            "question_type": "multiple_choice",
            "question_text": "Apa fungsi utama router?",
            "points": 2,
            "option_a": "Menghubungkan jaringan yang berbeda",
            "option_b": "Mencetak dokumen",
            "option_c": "Menyimpan file",
            "option_d": "Menampilkan gambar",
            "option_e": "Memutar audio",
            "correct_answer": "A"
        },
        {
            "question_type": "essay",
            "question_text": "Jelaskan fungsi router dalam jaringan komputer!",
            "points": 10,
            "essay_rubric": {
                "criteria": [
                    {
                        "name": "Ketepatan konsep",
                        "max_points": 5
                    },
                    {
                        "name": "Kelengkapan penjelasan",
                        "max_points": 3
                    },
                    {
                        "name": "Kejelasan bahasa",
                        "max_points": 2
                    }
                ]
            }
        }
    ]'::JSONB
)
ON CONFLICT (template_code)
DO NOTHING;

-- =========================================================
-- FUNGSI MENGAMBIL TEMPLATE AKTIF
-- =========================================================

CREATE OR REPLACE FUNCTION
public.get_exam_question_template(
    p_template_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_template JSONB;
BEGIN
    SELECT JSONB_BUILD_OBJECT(
        'id', t.id,
        'template_code', t.template_code,
        'template_name', t.template_name,
        'template_type', t.template_type,
        'file_format', t.file_format,
        'version', t.version,
        'description', t.description,
        'column_definitions', t.column_definitions,
        'example_data', t.example_data
    )
    INTO v_template
    FROM public.exam_question_templates t
    WHERE
        t.template_code = p_template_code
        AND t.is_active = TRUE;

    IF v_template IS NULL THEN
        RAISE EXCEPTION 'Template tidak ditemukan atau tidak aktif';
    END IF;

    RETURN v_template;
END;
$$;

REVOKE ALL ON FUNCTION
public.get_exam_question_template(TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_exam_question_template(TEXT)
TO service_role;

COMMENT ON TABLE public.exam_question_templates
IS 'Definisi template standar untuk impor dan ekspor bank soal CBT ASTS.';
