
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
async function resolveClassId(student) {
    if (student.class_id) return student.class_id;
    if (!student.class_name) return null;

    const { data, error } = await supabase
        .from('classes')
        .select('id')
        .ilike('name', student.class_name)
        .maybeSingle();

    if (error) throw new Error(error.message || `Gagal mencari kelas ${student.class_name}.`);
    return data?.id || null;
}

async function resolveSubjectId(question) {
    if (question.subject_id) return question.subject_id;

    let query = supabase.from('subjects').select('id');
    if (question.subject_code) {
        query = query.eq('code', question.subject_code);
    } else if (question.subject_name) {
        query = query.ilike('name', question.subject_name);
    } else {
        return null;
    }

    const { data, error } = await query.maybeSingle();
    if (error) throw new Error(error.message || 'Gagal mencari mata pelajaran.');
    return data?.id || null;
}

function chunks(items, size) {
    const output = [];
    for (let index = 0; index < items.length; index += size) {
        output.push(items.slice(index, index + size));
    }
    return output;
}

/**
 * Impor peserta melalui endpoint administrasi yang sesuai skema aktif.
 * Endpoint menerima maksimum 100 peserta per permintaan.
 */
export async function importStudents(rows, options = {}) {
    ensureSupabase();
    const validation = validateStudentImport(rows);
    if (validation.validCount === 0) {
        throw new Error('Tidak ada data peserta valid untuk diimpor.');
    }

    const prepared = [];
    for (let index = 0; index < validation.valid.length; index++) {
        const student = validation.valid[index];
        const classId = await resolveClassId(student);
        const password = student.password || options.defaultPassword || '';

        if (!classId) {
            throw new Error(`Kelas untuk peserta ${student.nis || student.full_name} tidak ditemukan. Isi class_id atau nama kelas yang cocok.`);
        }
        if (password.length < 8 || password.length > 72) {
            throw new Error(`Password peserta ${student.nis || student.full_name} wajib 8–72 karakter atau isi defaultPassword.`);
        }

        prepared.push({
            nis: student.nis,
            full_name: student.full_name,
            class_id: classId,
            password,
            row_number: index + 2
        });
    }

    const allResults = [];
    for (const batch of chunks(prepared, 100)) {
        const result = await callImportFunction(IMPORT_FUNCTIONS.STUDENTS, {
            action: 'import',
            students: batch
        });
        allResults.push(...(Array.isArray(result.results) ? result.results : []));
    }

    const imported = allResults.filter(item => item.success).length;
    const failed = allResults.length - imported;
    const details = allResults.map(item => ({
        row: item.row_number,
        identity: item.nis,
        status: item.success ? 'success' : 'failed',
        message: item.message || ''
    }));

    return {
        success: true,
        validation,
        imported,
        skipped: 0,
        failed: failed + validation.errorCount,
        details: [
            ...details,
            ...validation.errors.map(item => ({
                row: item.row,
                identity: item.identity,
                status: 'failed',
                message: (item.errors || []).join('; ')
            }))
        ],
        message: `${imported} peserta berhasil dibuat; ${failed + validation.errorCount} baris gagal.`
    };
}

/**
 * Impor guru menggunakan endpoint pengelolaan guru yang tersedia.
 * NIP tidak disimpan karena skema database aktif belum memiliki kolom NIP.
 */
export async function importTeachers(rows, options = {}) {
    ensureSupabase();
    const validation = validateTeacherImport(rows);
    if (validation.validCount === 0) {
        throw new Error('Tidak ada data guru valid untuk diimpor.');
    }

    const details = [];
    for (let index = 0; index < validation.valid.length; index++) {
        const teacher = validation.valid[index];
        const password = teacher.password || options.defaultPassword || '';
        if (password.length < 8 || password.length > 72) {
            details.push({
                row: index + 2,
                identity: teacher.email,
                status: 'failed',
                message: 'Password guru wajib 8–72 karakter atau isi defaultPassword.'
            });
            continue;
        }

        try {
            const result = await callImportFunction(IMPORT_FUNCTIONS.TEACHERS, {
                action: 'create',
                data: {
                    full_name: teacher.full_name,
                    email: teacher.email,
                    password,
                    subject_ids: Array.isArray(options.subjectIds) ? options.subjectIds : [],
                    is_active: teacher.is_active !== false
                }
            });
            details.push({
                row: index + 2,
                identity: teacher.email,
                status: 'success',
                message: result.message || 'Akun guru berhasil dibuat. NIP tidak disimpan pada skema database saat ini.'
            });
        } catch (error) {
            details.push({
                row: index + 2,
                identity: teacher.email,
                status: 'failed',
                message: error.message || 'Gagal membuat akun guru.'
            });
        }
    }

    const imported = details.filter(item => item.status === 'success').length;
    const failed = details.length - imported + validation.errorCount;
    return {
        success: true,
        validation,
        imported,
        skipped: 0,
        failed,
        details: [
            ...details,
            ...validation.errors.map(item => ({
                row: item.row,
                identity: item.identity,
                status: 'failed',
                message: (item.errors || []).join('; ')
            }))
        ],
        message: `${imported} guru berhasil dibuat; ${failed} baris gagal.`
    };
}

/**
 * Impor bank soal dengan pengelompokan per mata pelajaran.
 * Endpoint menerima maksimum 500 soal per permintaan.
 */
export async function importQuestions(rows, options = {}) {
    ensureSupabase();
    const validation = validateQuestionImport(rows);
    if (validation.validCount === 0) {
        throw new Error('Tidak ada soal valid untuk diimpor.');
    }

    const groups = new Map();
    for (const question of validation.valid) {
        const subjectId = await resolveSubjectId(question);
        if (!subjectId) {
            throw new Error(`Mata pelajaran untuk soal "${question.question_text.slice(0, 50)}" tidak ditemukan. Gunakan subject_id atau kode/nama yang cocok.`);
        }

        if (!groups.has(subjectId)) groups.set(subjectId, []);
        groups.get(subjectId).push({
            type: question.question_type,
            text: question.question_text,
            media: question.question_media || null,
            points: question.points,
            rubric: question.essay_rubric || null,
            options: (question.options || []).map(option => ({
                label: option.option_label,
                text: option.option_text,
                media: option.option_media || null,
                isCorrect: option.is_correct === true
            }))
        });
    }

    let imported = 0;
    const details = [];
    for (const [subjectId, questions] of groups.entries()) {
        for (const batch of chunks(questions, 500)) {
            const result = await callImportFunction(IMPORT_FUNCTIONS.QUESTIONS, {
                subjectId,
                questions: batch
            });
            const count = Number(result.importedCount || 0);
            imported += count;
            details.push({
                row: '',
                identity: subjectId,
                status: 'success',
                message: result.message || `${count} soal berhasil diimpor.`
            });
        }
    }

    const failed = validation.errorCount;
    return {
        success: true,
        validation,
        imported,
        skipped: 0,
        failed,
        details: [
            ...details,
            ...validation.errors.map(item => ({
                row: item.row,
                identity: item.identity,
                status: 'failed',
                message: (item.errors || []).join('; ')
            }))
        ],
        message: `${imported} soal berhasil diimpor; ${failed} baris tidak valid.`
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
