
import * as XLSX from "xlsx";

/**
 * CBT ASTS
 * Export hasil ujian ke Excel
 * SMK Muhammadiyah 3 Wates
 */

function safeText(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getFinalScore(result) {
  if (result.final_score !== undefined && result.final_score !== null) {
    return safeNumber(result.final_score);
  }

  return safeNumber(result.mcq_score) +
    safeNumber(result.essay_score);
}

function normalizeResult(result, index) {
  const student = result.student || {};
  const profile = student.profile || result.profile || {};
  const exam = result.exam || {};
  const classData = student.class || {};

  return {
    nomor: index + 1,
    nis: safeText(student.nis || result.nis),
    nama: safeText(
      student.full_name ||
      profile.full_name ||
      result.student_name
    ),
    kelas: safeText(
      classData.name ||
      student.class_name ||
      result.class_name
    ),
    mata_pelajaran: safeText(
      exam.subject_name ||
      result.subject_name
    ),
    ujian: safeText(exam.title || result.exam_title),
    pilihan_ganda: safeNumber(result.mcq_score),
    esai: safeNumber(result.essay_score),
    nilai_akhir: getFinalScore(result),
    status: safeText(result.status || "belum dinilai"),
    tanggal_mulai: formatDate(result.started_at),
    tanggal_selesai: formatDate(
      result.submitted_at || result.finished_at
    ),
  };
}

/**
 * Membuat sheet rekap nilai.
 */
function createSummarySheet(results) {
  const headers = [
    "No",
    "NIS",
    "Nama Peserta",
    "Kelas",
    "Mata Pelajaran",
    "Nama Ujian",
    "Nilai Pilihan Ganda",
    "Nilai Esai",
    "Nilai Akhir",
    "Status",
    "Waktu Mulai",
    "Waktu Selesai",
  ];

  const rows = results.map((item) => [
    item.nomor,
    item.nis,
    item.nama,
    item.kelas,
    item.mata_pelajaran,
    item.ujian,
    item.pilihan_ganda,
    item.esai,
    item.nilai_akhir,
    item.status,
    item.tanggal_mulai,
    item.tanggal_selesai,
  ]);

  const worksheet = XLSX.utils.aoa_to_sheet([
    ["REKAPITULASI HASIL ASESMEN"],
    ["SMK MUHAMMADIYAH 3 WATES"],
    [],
    headers,
    ...rows,
  ]);

  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 30 },
    { wch: 15 },
    { wch: 25 },
    { wch: 30 },
    { wch: 20 },
    { wch: 15 },
    { wch: 15 },
    { wch: 18 },
    { wch: 22 },
    { wch: 22 },
  ];

  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 11 } },
  ];

  return worksheet;
}

/**
 * Membuat sheet detail nilai.
 */
function createDetailSheet(details) {
  const headers = [
    "No",
    "NIS",
    "Nama Peserta",
    "Kelas",
    "Mata Pelajaran",
    "Nomor Soal",
    "Jenis Soal",
    "Nilai Maksimal",
    "Nilai Diperoleh",
    "Status Penilaian",
    "Catatan Guru",
  ];

  const rows = details.map((item, index) => {
    const student = item.student || {};
    const profile = student.profile || item.profile || {};
    const classData = student.class || {};

    return [
      index + 1,
      safeText(student.nis || item.nis),
      safeText(
        student.full_name ||
        profile.full_name ||
        item.student_name
      ),
      safeText(classData.name || item.class_name),
      safeText(item.subject_name),
      safeText(item.question_number),
      safeText(item.question_type),
      safeNumber(item.max_points),
      safeNumber(item.points_awarded),
      safeText(item.is_graded ? "Sudah dinilai" : "Belum dinilai"),
      safeText(item.teacher_feedback),
    ];
  });

  const worksheet = XLSX.utils.aoa_to_sheet([
    ["DETAIL PENILAIAN PESERTA"],
    [],
    headers,
    ...rows,
  ]);

  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 30 },
    { wch: 15 },
    { wch: 25 },
    { wch: 14 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 40 },
  ];

  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
  ];

  return worksheet;
}

/**
 * Mengekspor hasil ujian ke Excel.
 *
 * @param {Object} options
 * @param {Array} options.results Data rekap hasil ujian.
 * @param {Array} options.details Data detail jawaban/nilai.
 * @param {string} options.examName Nama ujian.
 * @param {string} options.subjectName Nama mata pelajaran.
 */
export function exportResultsToExcel({
  results = [],
  details = [],
  examName = "Hasil Asesmen",
  subjectName = "",
} = {}) {
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error("Tidak ada data hasil ujian untuk diekspor.");
  }

  const normalizedResults = results.map(normalizeResult);

  const workbook = XLSX.utils.book_new();

  const summarySheet = createSummarySheet(normalizedResults);
  XLSX.utils.book_append_sheet(
    workbook,
    summarySheet,
    "Rekap Nilai"
  );

  if (details.length > 0) {
    const detailSheet = createDetailSheet(details);

    XLSX.utils.book_append_sheet(
      workbook,
      detailSheet,
      "Detail Nilai"
    );
  }

  const safeExamName = safeText(examName)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 50);

  const safeSubject = safeText(subjectName)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 30);

  const fileName = [
    "Rekap_Nilai_CBT_ASTS",
    safeSubject,
    safeExamName,
  ].filter(Boolean).join("_") + ".xlsx";

  XLSX.writeFile(workbook, fileName);

  return {
    success: true,
    fileName,
    totalParticipants: normalizedResults.length,
  };
}

/**
 * Mengekspor satu kelas.
 */
export function exportClassResults(results, className) {
  const filtered = results.filter((result) => {
    const student = result.student || {};
    const classData = student.class || {};

    const name = safeText(
      classData.name ||
      student.class_name ||
      result.class_name
    );

    return name.toLowerCase() ===
      safeText(className).toLowerCase();
  });

  if (filtered.length === 0) {
    throw new Error("Tidak ditemukan hasil ujian untuk kelas tersebut.");
  }

  return exportResultsToExcel({
    results: filtered,
    examName: "Rekap Kelas",
  });
}
