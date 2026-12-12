
import { supabase, isSupabaseConfigured } from './supabase.js';

/**
 * IMPORT SERVICE
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Semua proses penyimpanan impor dilakukan melalui
 * Supabase Edge Functions.
 *
 * Jangan menyimpan SERVICE_ROLE_KEY di frontend.
 */

const IMPORT_FUNCTIONS = {
    STUDENTS: 'admin-manage-student',
    QUESTIONS: 'import-questions',
    TEACHERS: 'admin-manage-teacher'
};

const MAX_IMPORT_ROWS = 5000;

/**
 * Memastikan Supabase sudah dikonfigurasi.
 */
function ensureSupabase() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error(
            'Supabase belum dikonfigurasi. Periksa konfigurasi .env.'
        );
    }
}

/**
 * Memastikan data berupa array.
 */
function validateRows(rows) {
    if (!Array.isArray(rows)) {
        throw new Error('Data impor harus berupa array.');
    }

    if (rows.length === 0) {
        throw new Error('Tidak ada data yang akan diimpor.');
    }

    if (rows.length > MAX_IMPORT_ROWS) {
        throw new Error(
            `Maksimal ${MAX_IMPORT_ROWS} baris dalam satu proses impor.`
        );
    }

    return true;
}

/**
 * Memanggil Edge Function impor.
 */
async function callImportFunction(functionName, payload) {
    ensureSupabase();

    const { data, error } = await supabase.functions.invoke(
        functionName,
        {
            body: payload
        }
    );

    if (error) {
        console.error(
            `Import function error (${functionName}):`,
            error
        );

        throw new Error(
            error.message || 'Gagal menghubungi layanan impor.'
        );
    }

    if (!data) {
        throw new Error('Server tidak memberikan respons.');
    }

    if (data.success === false) {
        throw new Error(data.message || 'Proses impor gagal.');
    }

    const payload = data.data && typeof data.data === 'object'
        ? data.data
        : data;

    return {
        ...payload,
        success: data.success ?? payload.success ?? true,
        message: data.message || payload.message || ''
    };
}

/**
 * Membersihkan teks.
 */
function cleanText(value) {
    if (value === null || value === undefined) {
        return '';
    }

    return String(value).trim();
}

/**
 * Normalisasi status aktif.
 */
function normalizeBoolean(value, defaultValue = true) {
    if (
        value === null ||
        value === undefined ||
        value === ''
    ) {
        return defaultValue;
    }

    if (typeof value === 'boolean') {
        return value;
    }

    const normalized = String(value)
        .trim()
        .toLowerCase();

    if (['1', 'true', 'aktif', 'active', 'ya', 'yes'].includes(normalized)) {
        return true;
    }

    if (['0', 'false', 'nonaktif', 'inactive', 'tidak', 'no'].includes(normalized)) {
        return false;
    }

    return defaultValue;
}

/**
 * Memvalidasi data peserta.
 *
 * Kolom yang didukung:
 * nis, full_name, class_id, username, password,
 * email, phone, is_active.
 */
export function validateStudentImport(rows) {
    validateRows(rows);

    const valid = [];
    const errors = [];
    const seenNIS = new Set();
    const seenUsername = new Set();

    rows.forEach((row, index) => {
        const rowNumber = index + 2;

        const student = {
            nis: cleanText(row.nis || row.NIS),
            full_name: cleanText(
                row.full_name ||
                row.nama ||
                row.nama_lengkap
            ),
            class_id: cleanText(row.class_id),
            class_name: cleanText(
                row.class_name ||
                row.nama_kelas ||
                row.kelas
            ),
            username: cleanText(
                row.username ||
                row.nis ||
                row.NIS
            ),
            password: cleanText(row.password),
            email: cleanText(row.email).toLowerCase(),
            phone: cleanText(row.phone || row.telepon),
            is_active: normalizeBoolean(row.is_active)
        };

        const rowErrors = [];

        if (!student.nis) {
            rowErrors.push('NIS wajib diisi.');
        }

        if (!student.full_name) {
            rowErrors.push('Nama peserta wajib diisi.');
        }

        if (!student.class_id && !student.class_name) {
            rowErrors.push('Kelas wajib diisi.');
        }

        if (student.nis && seenNIS.has(student.nis)) {
            rowErrors.push('NIS duplikat dalam file impor.');
        }

        if (
            student.username &&
            seenUsername.has(student.username)
        ) {
            rowErrors.push('Username duplikat dalam file impor.');
        }

        if (student.nis) {
            seenNIS.add(student.nis);
        }

        if (student.username) {
            seenUsername.add(student.username);
        }

        if (rowErrors.length > 0) {
            errors.push({
                row: rowNumber,
                identity: student.nis || student.full_name,
                errors: rowErrors
            });
        } else {
            valid.push(student);
        }
    });

    return {
        valid,
        errors,
        total: rows.length,
        validCount: valid.length,
        errorCount: errors.length
    };
}

/**
 * Memvalidasi data guru.
 *
 * Kolom:
 * nip, full_name, email, phone, is_active.
 */
export function validateTeacherImport(rows) {
    validateRows(rows);

    const valid = [];
    const errors = [];
    const seenNIP = new Set();
    const seenEmail = new Set();

    rows.forEach((row, index) => {
        const rowNumber = index + 2;

        const teacher = {
            nip: cleanText(row.nip || row.NIP),
            full_name: cleanText(
                row.full_name ||
                row.nama ||
                row.nama_lengkap
            ),
            email: cleanText(row.email).toLowerCase(),
            password: cleanText(row.password),
            phone: cleanText(row.phone || row.telepon),
            is_active: normalizeBoolean(row.is_active)
        };

        const rowErrors = [];

        if (!teacher.full_name) {
            rowErrors.push('Nama guru wajib diisi.');
        }

        if (!teacher.email) {
            rowErrors.push('Email guru wajib diisi.');
        } else if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(teacher.email)
        ) {
            rowErrors.push('Format email tidak valid.');
        }

        if (teacher.nip && seenNIP.has(teacher.nip)) {
            rowErrors.push('NIP duplikat dalam file impor.');
        }

        if (teacher.email && seenEmail.has(teacher.email)) {
            rowErrors.push('Email duplikat dalam file impor.');
        }

        if (teacher.nip) {
            seenNIP.add(teacher.nip);
        }

        if (teacher.email) {
            seenEmail.add(teacher.email);
        }

        if (rowErrors.length > 0) {
            errors.push({
                row: rowNumber,
                identity: teacher.email || teacher.full_name,
                errors: rowErrors
            });
        } else {
            valid.push(teacher);
        }
    });

    return {
        valid,
        errors,
        total: rows.length,
        validCount: valid.length,
        errorCount: errors.length
    };
}

/**
 * Memvalidasi bank soal.
 *
 * Format MCQ:
 * question_type = mcq
 * option_A sampai option_E
 * correct_option = A/B/C/D/E
 *
 * Format esai:
 * question_type = essay
 * essay_rubric
 */
export function validateQuestionImport(rows) {
    validateRows(rows);

    const valid = [];
    const errors = [];

    rows.forEach((row, index) => {
        const rowNumber = index + 2;

        const questionType = cleanText(
            row.question_type || row.jenis
        ).toLowerCase();

        const question = {
            subject_id: cleanText(row.subject_id),
            subject_code: cleanText(row.subject_code),
            subject_name: cleanText(row.subject_name || row.mapel),
            question_type: questionType,
            question_text: cleanText(
                row.question_text ||
                row.question ||
                row.soal
            ),
            question_media: cleanText(row.question_media),
            points: Number(row.points ?? row.bobot ?? 1),
            essay_rubric: cleanText(row.essay_rubric),
            is_active: normalizeBoolean(row.is_active),
            options: []
        };

        const rowErrors = [];

        if (!question.subject_id && !question.subject_code && !question.subject_name) {
            rowErrors.push('Mata pelajaran wajib diisi.');
        }

        if (!question.question_text) {
            rowErrors.push('Isi soal wajib diisi.');
        }

        if (!['mcq', 'essay'].includes(question.question_type)) {
            rowErrors.push(
                'Jenis soal harus mcq atau essay.'
            );
        }

        if (
            !Number.isFinite(question.points) ||
            question.points <= 0
        ) {
            rowErrors.push('Bobot soal harus lebih dari 0.');
        }

        if (question.question_type === 'mcq') {
            const labels = ['A', 'B', 'C', 'D', 'E'];

            question.options = labels.map((label) => ({
                option_label: label,
                option_text: cleanText(
                    row[`option_${label}`] ||
                    row[`opsi_${label}`]
                ),
                option_media: cleanText(
                    row[`option_${label}_media`]
                ),
                is_correct:
                    cleanText(row.correct_option).toUpperCase() === label
            }));

            const filledOptions = question.options.filter(
                (option) => option.option_text
            );

            if (filledOptions.length !== 5) {
                rowErrors.push(
                    'Soal pilihan ganda harus memiliki lima opsi A-E.'
                );
            }

            const correctOption = cleanText(
                row.correct_option
            ).toUpperCase();

            if (!labels.includes(correctOption)) {
                rowErrors.push(
                    'Kunci jawaban harus A, B, C, D, atau E.'
                );
            }
        }

        if (
            question.question_type === 'essay' &&
            !question.essay_rubric
        ) {
            rowErrors.push(
                'Pedoman penilaian esai wajib diisi.'
            );
        }

        if (rowErrors.length > 0) {
            errors.push({
                row: rowNumber,
                identity: question.question_text.slice(0, 60),
                errors: rowErrors
            });
        } else {
            valid.push(question);
        }
    });

    return {
        valid,
        errors,
        total: rows.length,
        validCount: valid.length,
        errorCount: errors.length
    };
}

/**
 * Mengimpor peserta.
 *
 * Edge Function bertanggung jawab:
 * - memverifikasi role admin;
 * - mencocokkan kelas;
 * - membuat akun Auth dengan aman;
 * - membuat profil dan data peserta;
 * - mendeteksi NIS/username yang sudah digunakan;
 * - mengembalikan laporan per baris.
 */
export async function importStudents(rows, options = {}) {
    const validation = validateStudentImport(rows);

    if (validation.validCount === 0) {
        throw new Error(
            'Tidak ada data peserta valid untuk diimpor.'
        );
    }

    const result = await callImportFunction(
        IMPORT_FUNCTIONS.STUDENTS,
        {
            students: validation.valid,
            skip_existing: options.skipExisting !== false,
            create_accounts: options.createAccounts !== false,
            default_password: options.defaultPassword || null
        }
    );

    return {
        ...result,
        validation,
        imported: Number(result.imported || 0),
        skipped: Number(result.skipped || 0),
        failed: Number(result.failed || 0),
        details: Array.isArray(result.details)
            ? result.details
            : []
    };
}

/**
 * Mengimpor guru.
 */
export async function importTeachers(rows, options = {}) {
    const validation = validateTeacherImport(rows);

    if (validation.validCount === 0) {
        throw new Error(
            'Tidak ada data guru valid untuk diimpor.'
        );
    }

    const result = await callImportFunction(
        IMPORT_FUNCTIONS.TEACHERS,
        {
            teachers: validation.valid,
            skip_existing: options.skipExisting !== false,
            create_accounts: options.createAccounts !== false
        }
    );

    return {
        ...result,
        validation,
        imported: Number(result.imported || 0),
        skipped: Number(result.skipped || 0),
        failed: Number(result.failed || 0),
        details: Array.isArray(result.details)
            ? result.details
            : []
    };
}

/**
 * Mengimpor bank soal.
 *
 * Kunci jawaban hanya dikirim ke backend tepercaya.
 * Jangan tampilkan is_correct pada antarmuka peserta.
 */
export async function importQuestions(rows, options = {}) {
    const validation = validateQuestionImport(rows);

    if (validation.validCount === 0) {
        throw new Error(
            'Tidak ada soal valid untuk diimpor.'
        );
    }

    const result = await callImportFunction(
        IMPORT_FUNCTIONS.QUESTIONS,
        {
            questions: validation.valid,
            skip_existing: options.skipExisting !== false,
            update_existing: options.updateExisting === true
        }
    );

    return {
        ...result,
        validation,
        imported: Number(result.imported || 0),
        skipped: Number(result.skipped || 0),
        failed: Number(result.failed || 0),
        details: Array.isArray(result.details)
            ? result.details
            : []
    };
}

/**
 * Menghasilkan ringkasan hasil impor.
 */
export function getImportSummary(result = {}) {
    const imported = Number(result.imported || 0);
    const skipped = Number(result.skipped || 0);
    const failed = Number(result.failed || 0);

    return {
        imported,
        skipped,
        failed,
        total: imported + skipped + failed,
        successRate:
            imported + skipped + failed > 0
                ? Math.round(
                    imported /
                    (imported + skipped + failed) *
                    100
                )
                : 0
    };
}

/**
 * Mengubah detail error impor menjadi teks.
 */
export function formatImportErrors(errors = []) {
    if (!Array.isArray(errors)) {
        return '';
    }

    return errors.map((item) => {
        const messages = Array.isArray(item.errors)
            ? item.errors.join('; ')
            : String(item.message || 'Kesalahan tidak diketahui');

        return `Baris ${item.row}: ${messages}`;
    }).join('\n');
}

/**
 * Mengunduh laporan hasil impor dalam bentuk CSV.
 */
export function exportImportReport(result = {}) {
    const details = Array.isArray(result.details)
        ? result.details
        : [];

    if (details.length === 0) {
        throw new Error(
            'Tidak ada detail laporan untuk diunduh.'
        );
    }

    const headers = [
        'Baris',
        'Identitas',
        'Status',
        'Pesan'
    ];

    const rows = details.map((item) => [
        item.row ?? '',
        item.identity ?? '',
        item.status ?? '',
        item.message ?? ''
    ]);

    const escapeCSV = (value) => {
        const text = String(value ?? '');
        return `"${text.replace(/"/g, '""')}"`;
    };

    const csv = [
        headers,
        ...rows
    ].map((row) =>
        row.map(escapeCSV).join(',')
    ).join('\r\n');

    const blob = new Blob(
        ['\uFEFF' + csv],
        { type: 'text/csv;charset=utf-8;' }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = `laporan-impor-${Date.now()}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);

    return true;
}
