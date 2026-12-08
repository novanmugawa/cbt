
import * as XLSX from "xlsx";

/**
 * CBT ASTS - Import Soal Excel
 * SMK Muhammadiyah 3 Wates
 *
 * Format Excel:
 * Sheet: Soal
 *
 * Kolom:
 * tipe
 * pertanyaan
 * media_soal
 * poin
 * pilihan_a
 * pilihan_b
 * pilihan_c
 * pilihan_d
 * pilihan_e
 * kunci
 * rubrik
 */

const REQUIRED_COLUMNS = [
  "tipe",
  "pertanyaan",
  "poin",
];

const MAX_FILE_SIZE = 10 * 1024 * 1024;

function clean(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function normalizeType(value) {
  const type = clean(value).toLowerCase();

  if (["pg", "pilihan ganda", "pilihan_ganda", "mcq"].includes(type)) {
    return "mcq";
  }

  if (["esai", "essay", "uraian"].includes(type)) {
    return "essay";
  }

  return "";
}

function normalizeMedia(value) {
  const media = clean(value);
  return media || null;
}

function validateMedia(value, label) {
  if (!value) return;

  if (
    !value.startsWith("https://") &&
    !value.startsWith("questions/")
  ) {
    throw new Error(
      `${label}: media harus berupa URL HTTPS atau path Storage questions/.`,
    );
  }
}

function parseRow(row, rowNumber) {
  const type = normalizeType(row.tipe);
  const questionText = clean(row.pertanyaan);
  const points = Number(row.poin || 1);

  if (!type) {
    throw new Error(`Baris ${rowNumber}: tipe soal tidak valid.`);
  }

  if (!questionText) {
    throw new Error(`Baris ${rowNumber}: pertanyaan kosong.`);
  }

  if (!Number.isFinite(points) || points <= 0 || points > 100) {
    throw new Error(`Baris ${rowNumber}: poin harus 1 sampai 100.`);
  }

  const questionMedia = normalizeMedia(row.media_soal);
  validateMedia(questionMedia, `Baris ${rowNumber}`);

  const question = {
    question_type: type,
    question_text: questionText,
    question_media: questionMedia,
    points,
    essay_rubric: null,
    options: [],
  };

  if (type === "mcq") {
    const optionLabels = ["A", "B", "C", "D", "E"];

    const options = optionLabels.map((label) => {
      const text = clean(row[`pilihan_${label.toLowerCase()}`]);

      if (!text) {
        throw new Error(
          `Baris ${rowNumber}: pilihan ${label} kosong.`,
        );
      }

      return {
        label,
        text,
        media: null,
      };
    });

    const correctOption = clean(row.kunci).toUpperCase();

    if (!optionLabels.includes(correctOption)) {
      throw new Error(
        `Baris ${rowNumber}: kunci harus A, B, C, D, atau E.`,
      );
    }

    question.options = options;
    question.correct_option = correctOption;
  } else {
    question.essay_rubric = clean(row.rubrik) || null;
  }

  return question;
}

/**
 * Membaca file Excel dan menghasilkan daftar soal.
 *
 * @param {File} file File Excel dari input browser.
 * @returns {Promise<{questions: Array, errors: Array}>}
 */
export async function readQuestionExcel(file) {
  if (!file) {
    throw new Error("File Excel belum dipilih.");
  }

  if (file.size > MAX_FILE_SIZE) {
    throw new Error("Ukuran file maksimal 10 MB.");
  }

  const extension = file.name.split(".").pop().toLowerCase();

  if (!["xlsx", "xls"].includes(extension)) {
    throw new Error("Format file harus XLSX atau XLS.");
  }

  const buffer = await file.arrayBuffer();

  const workbook = XLSX.read(buffer, {
    type: "array",
    cellDates: false,
  });

  const sheetName = workbook.SheetNames.includes("Soal")
    ? "Soal"
    : workbook.SheetNames[0];

  if (!sheetName) {
    throw new Error("Sheet Excel tidak ditemukan.");
  }

  const worksheet = workbook.Sheets[sheetName];

  const rows = XLSX.utils.sheet_to_json(worksheet, {
    defval: "",
    raw: false,
  });

  if (rows.length === 0) {
    throw new Error("File Excel tidak memiliki data soal.");
  }

  const columns = Object.keys(rows[0]).map((key) =>
    key.trim().toLowerCase()
  );

  const missingColumns = REQUIRED_COLUMNS.filter(
    (column) => !columns.includes(column),
  );

  if (missingColumns.length > 0) {
    throw new Error(
      `Kolom wajib belum tersedia: ${missingColumns.join(", ")}`,
    );
  }

  const questions = [];
  const errors = [];

  rows.forEach((row, index) => {
    const rowNumber = index + 2;

    try {
      const normalizedRow = {};

      Object.entries(row).forEach(([key, value]) => {
        normalizedRow[key.trim().toLowerCase()] = value;
      });

      questions.push(parseRow(normalizedRow, rowNumber));
    } catch (error) {
      errors.push({
        row: rowNumber,
        message: error.message,
      });
    }
  });

  return {
    questions,
    errors,
    totalRows: rows.length,
    validRows: questions.length,
    invalidRows: errors.length,
  };
}

/**
 * Mengirim data soal ke Supabase Edge Function.
 *
 * @param {Object} supabase Client Supabase.
 * @param {string} examId ID ujian.
 * @param {Array} questions Daftar soal yang sudah divalidasi.
 */
export async function uploadQuestions(
  supabase,
  examId,
  questions,
) {
  if (!supabase) {
    throw new Error("Koneksi Supabase tidak tersedia.");
  }

  if (!examId) {
    throw new Error("ID ujian belum dipilih.");
  }

  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error("Tidak ada soal yang akan diimpor.");
  }

  const { data, error } = await supabase.functions.invoke(
    "import-questions",
    {
      body: {
        examId,
        questions,
      },
    },
  );

  if (error) {
    throw new Error(
      error.message || "Gagal mengirim soal ke server.",
    );
  }

  if (!data?.success) {
    throw new Error(
      data?.message || "Proses impor soal gagal.",
    );
  }

  return data;
}

/**
 * Membuat template Excel kosong.
 */
export function downloadQuestionTemplate() {
  const headers = [
    {
      tipe: "pg",
      pertanyaan: "Contoh pertanyaan pilihan ganda",
      media_soal: "",
      poin: 2,
      pilihan_a: "Pilihan A",
      pilihan_b: "Pilihan B",
      pilihan_c: "Pilihan C",
      pilihan_d: "Pilihan D",
      pilihan_e: "Pilihan E",
      kunci: "A",
      rubrik: "",
    },
    {
      tipe: "esai",
      pertanyaan: "Contoh pertanyaan esai",
      media_soal: "",
      poin: 10,
      pilihan_a: "",
      pilihan_b: "",
      pilihan_c: "",
      pilihan_d: "",
      pilihan_e: "",
      kunci: "",
      rubrik: "Penilaian berdasarkan ketepatan dan kelengkapan jawaban.",
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(headers);
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(workbook, worksheet, "Soal");

  XLSX.writeFile(workbook, "Template_Import_Soal_CBT_ASTS.xlsx");
}
