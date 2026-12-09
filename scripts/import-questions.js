
import { readSheet } from "read-excel-file/node";
import { writeFile } from "node:fs/promises";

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

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        value += '"';
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\\n" || char === "\\r") && !quoted) {
      if (char === "\\r" && text[index + 1] === "\\n") index++;
      row.push(value);
      if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  row.push(value);
  if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
  return rows;
}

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

  if (!["xlsx", "csv"].includes(extension)) {
    throw new Error("Format file harus XLSX atau CSV. File XLS lama perlu disimpan ulang sebagai XLSX.");
  }

  const sheetRows = extension === "csv"
    ? parseCsvRows(await file.text())
    : await readSheet(file);
  if (sheetRows.length < 2) {
    throw new Error("File Excel tidak memiliki data soal.");
  }

  const columns = sheetRows[0].map((key) => clean(key).toLowerCase());
  const rows = sheetRows.slice(1)
    .filter((cells) => cells.some((value) => clean(value) !== ""))
    .map((cells) => Object.fromEntries(
      columns.map((column, index) => [column, cells[index] ?? ""]).filter(([column]) => column)
    ));

  if (rows.length === 0) {
    throw new Error("File Excel tidak memiliki data soal.");
  }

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
export async function downloadQuestionTemplate() {
  const headers = [
    "tipe", "pertanyaan", "media_soal", "poin",
    "pilihan_a", "pilihan_b", "pilihan_c", "pilihan_d", "pilihan_e",
    "kunci", "rubrik",
  ];
  const rows = [
    ["pg", "Contoh pertanyaan pilihan ganda", "", 2, "Pilihan A", "Pilihan B", "Pilihan C", "Pilihan D", "Pilihan E", "A", ""],
    ["esai", "Contoh pertanyaan esai", "", 10, "", "", "", "", "", "", "Penilaian berdasarkan ketepatan dan kelengkapan jawaban."],
  ];
  const escapeCsv = (value) => {
    let text = String(value ?? "");
    if (/^[=+@-]/.test(text)) text = "'" + text;
    return /[",\\r\\n]/.test(text)
      ? '"' + text.replace(/"/g, '""') + '"'
      : text;
  };
  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCsv).join(","))
    .join("\\r\\n");
  await writeFile(
    "Template_Import_Soal_CBT_ASTS.csv",
    "\\uFEFF" + csv,
    "utf8",
  );
}
