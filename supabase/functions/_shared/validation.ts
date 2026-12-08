
/**
 * CBT ASTS - Request Validation
 * SMK Muhammadiyah 3 Wates
 *
 * Validasi data untuk Supabase Edge Functions.
 */

export interface ValidationResult<T = unknown> {
    valid: boolean;
    data?: T;
    errors: string[];
}

export interface StudentInput {
    nis: string;
    full_name: string;
    class_id: string;
    username?: string;
    email?: string;
    phone?: string;
    is_active?: boolean;
}

export interface QuestionOptionInput {
    option_label: string;
    option_text: string;
    option_media?: string | null;
}

export interface QuestionInput {
    question_type: 'mcq' | 'essay';
    question_text: string;
    question_media?: string | null;
    points: number;
    options?: QuestionOptionInput[];
    correct_option?: string;
    essay_rubric?: string;
}

export interface ExamAnswerInput {
    question_id: string;
    answer: string;
}

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{4,30}$/;

const EMAIL_PATTERN =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const NIS_PATTERN = /^[0-9]{4,30}$/;

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'];

/**
 * Memastikan nilai berupa string.
 */
export function isString(value: unknown): value is string {
    return typeof value === 'string';
}

/**
 * Memastikan string tidak kosong.
 */
export function isNonEmptyString(
    value: unknown,
    minLength = 1,
    maxLength = 5000
): boolean {
    if (!isString(value)) return false;

    const cleaned = value.trim();

    return cleaned.length >= minLength &&
        cleaned.length <= maxLength;
}

/**
 * Memastikan nilai berupa angka.
 */
export function isValidNumber(
    value: unknown,
    min = 0,
    max = Number.MAX_SAFE_INTEGER
): boolean {
    if (value === null || value === undefined || value === '') {
        return false;
    }

    const number = Number(value);

    return Number.isFinite(number) &&
        number >= min &&
        number <= max;
}

/**
 * Memeriksa UUID.
 */
export function isValidUUID(value: unknown): boolean {
    return typeof value === 'string' &&
        UUID_PATTERN.test(value);
}

/**
 * Memeriksa username.
 */
export function isValidUsername(value: unknown): boolean {
    return typeof value === 'string' &&
        USERNAME_PATTERN.test(value);
}

/**
 * Memeriksa email.
 */
export function isValidEmail(value: unknown): boolean {
    return typeof value === 'string' &&
        EMAIL_PATTERN.test(value) &&
        value.length <= 254;
}

/**
 * Memeriksa NIS.
 */
export function isValidNIS(value: unknown): boolean {
    return typeof value === 'string' &&
        NIS_PATTERN.test(value);
}

/**
 * Memeriksa password.
 */
export function isValidPassword(value: unknown): boolean {
    return typeof value === 'string' &&
        value.length >= 8 &&
        value.length <= 128;
}

/**
 * Memeriksa nama lengkap.
 */
export function isValidFullName(value: unknown): boolean {
    return isNonEmptyString(value, 3, 150);
}

/**
 * Memeriksa nomor telepon.
 */
export function isValidPhone(value: unknown): boolean {
    if (value === undefined || value === null || value === '') {
        return true;
    }

    return typeof value === 'string' &&
        /^\+?[0-9\s-]{8,20}$/.test(value);
}

/**
 * Memeriksa role akun.
 */
export function isValidRole(
    value: unknown
): value is 'admin' | 'teacher' | 'proctor' | 'student' {
    return [
        'admin',
        'teacher',
        'proctor',
        'student'
    ].includes(String(value));
}

/**
 * Memeriksa tipe soal.
 */
export function isValidQuestionType(
    value: unknown
): value is 'mcq' | 'essay' {
    return value === 'mcq' || value === 'essay';
}

/**
 * Memeriksa token ujian.
 */
export function isValidExamToken(value: unknown): boolean {
    return typeof value === 'string' &&
        /^[A-Za-z0-9-]{4,30}$/.test(value);
}

/**
 * Memeriksa tanggal.
 */
export function isValidDate(value: unknown): boolean {
    if (typeof value !== 'string') return false;

    return !Number.isNaN(Date.parse(value));
}

/**
 * Memeriksa durasi ujian dalam menit.
 */
export function isValidDuration(value: unknown): boolean {
    return isValidNumber(value, 1, 600);
}

/**
 * Memeriksa nilai ujian.
 */
export function isValidScore(
    score: unknown,
    maximum = 100
): boolean {
    return isValidNumber(score, 0, maximum);
}

/**
 * Validasi data siswa.
 */
export function validateStudent(
    input: StudentInput
): ValidationResult<StudentInput> {
    const errors: string[] = [];

    if (!isValidNIS(input?.nis)) {
        errors.push('NIS harus terdiri dari 4 sampai 30 angka.');
    }

    if (!isValidFullName(input?.full_name)) {
        errors.push('Nama siswa wajib diisi (3-150 karakter).');
    }

    if (!isValidUUID(input?.class_id)) {
        errors.push('ID kelas tidak valid.');
    }

    if (
        input?.username !== undefined &&
        !isValidUsername(input.username)
    ) {
        errors.push('Username harus 4-30 karakter.');
    }

    if (
        input?.email &&
        !isValidEmail(input.email)
    ) {
        errors.push('Format email tidak valid.');
    }

    if (!isValidPhone(input?.phone)) {
        errors.push('Format nomor telepon tidak valid.');
    }

    if (
        input?.is_active !== undefined &&
        typeof input.is_active !== 'boolean'
    ) {
        errors.push('Status aktif harus berupa boolean.');
    }

    return {
        valid: errors.length === 0,
        data: input,
        errors
    };
}

/**
 * Validasi opsi pilihan ganda.
 */
export function validateQuestionOptions(
    options: QuestionOptionInput[]
): ValidationResult<QuestionOptionInput[]> {
    const errors: string[] = [];

    if (!Array.isArray(options)) {
        return {
            valid: false,
            errors: ['Daftar opsi harus berupa array.']
        };
    }

    if (options.length !== 5) {
        errors.push('Pilihan ganda harus memiliki tepat 5 opsi A-E.');
    }

    const labels = options.map(option =>
        String(option?.option_label || '').toUpperCase()
    );

    for (const label of OPTION_LABELS) {
        if (!labels.includes(label)) {
            errors.push(`Opsi ${label} belum tersedia.`);
        }
    }

    if (new Set(labels).size !== labels.length) {
        errors.push('Label opsi tidak boleh duplikat.');
    }

    for (const option of options) {
        if (!isNonEmptyString(option?.option_text, 1, 5000)) {
            errors.push(
                `Teks opsi ${option?.option_label || ''} tidak valid.`
            );
        }
    }

    return {
        valid: errors.length === 0,
        data: options,
        errors
    };
}

/**
 * Validasi soal.
 */
export function validateQuestion(
    input: QuestionInput
): ValidationResult<QuestionInput> {
    const errors: string[] = [];

    if (!isValidQuestionType(input?.question_type)) {
        errors.push('Tipe soal tidak valid.');
    }

    if (!isNonEmptyString(input?.question_text, 1, 20000)) {
        errors.push('Teks soal wajib diisi (maksimal 20.000 karakter).');
    }

    if (!isValidNumber(input?.points, 0, 1000)) {
        errors.push('Bobot soal harus berupa angka 0-1000.');
    }

    if (input?.question_type === 'mcq') {
        const optionResult = validateQuestionOptions(
            input.options || []
        );

        errors.push(...optionResult.errors);

        if (
            !OPTION_LABELS.includes(
                String(input.correct_option || '').toUpperCase()
            )
        ) {
            errors.push('Kunci jawaban harus A, B, C, D, atau E.');
        }
    }

    if (
        input?.question_type === 'essay' &&
        input.essay_rubric !== undefined &&
        !isNonEmptyString(input.essay_rubric, 1, 10000)
    ) {
        errors.push('Rubrik esai tidak valid.');
    }

    return {
        valid: errors.length === 0,
        data: input,
        errors
    };
}

/**
 * Validasi jawaban peserta.
 */
export function validateExamAnswer(
    answer: ExamAnswerInput
): ValidationResult<ExamAnswerInput> {
    const errors: string[] = [];

    if (!isValidUUID(answer?.question_id)) {
        errors.push('ID soal tidak valid.');
    }

    if (
        !isString(answer?.answer) ||
        answer.answer.length > 20000
    ) {
        errors.push('Format jawaban tidak valid.');
    }

    return {
        valid: errors.length === 0,
        data: answer,
        errors
    };
}

/**
 * Validasi kumpulan jawaban peserta.
 */
export function validateExamAnswers(
    answers: ExamAnswerInput[]
): ValidationResult<ExamAnswerInput[]> {
    const errors: string[] = [];

    if (!Array.isArray(answers)) {
        return {
            valid: false,
            errors: ['Jawaban harus berupa array.']
        };
    }

    if (answers.length > 500) {
        errors.push('Jumlah jawaban melebihi batas maksimal.');
    }

    const questionIds = new Set<string>();

    answers.forEach((answer, index) => {
        const result = validateExamAnswer(answer);

        result.errors.forEach(error => {
            errors.push(`Jawaban ke-${index + 1}: ${error}`);
        });

        if (answer?.question_id) {
            if (questionIds.has(answer.question_id)) {
                errors.push(
                    `ID soal duplikat: ${answer.question_id}`
                );
            }

            questionIds.add(answer.question_id);
        }
    });

    return {
        valid: errors.length === 0,
        data: answers,
        errors
    };
}

/**
 * Validasi pagination.
 */
export function validatePagination(
    page: unknown,
    limit: unknown
): {
    page: number;
    limit: number;
} {
    const safePage = Number(page);
    const safeLimit = Number(limit);

    return {
        page: Number.isInteger(safePage) && safePage > 0
            ? safePage
            : 1,

        limit: Number.isInteger(safeLimit) &&
            safeLimit > 0 &&
            safeLimit <= 100
            ? safeLimit
            : 50
    };
}

/**
 * Membersihkan input teks sederhana.
 *
 * Catatan: fungsi ini bukan pengganti escaping HTML.
 * Gunakan textContent saat menampilkan input pengguna.
 */
export function sanitizeText(
    value: unknown,
    maxLength = 5000
): string {
    if (typeof value !== 'string') return '';

    return value
        .replace(/\u0000/g, '')
        .trim()
        .slice(0, maxLength);
}

/**
 * Memastikan request menggunakan JSON.
 */
export function validateJsonRequest(
    req: Request
): boolean {
    const contentType = req.headers.get('content-type') || '';

    return contentType
        .toLowerCase()
        .includes('application/json');
}

/**
 * Memeriksa metode HTTP yang diizinkan.
 */
export function validateHttpMethod(
    req: Request,
    allowedMethods: string[]
): boolean {
    return allowedMethods.includes(req.method.toUpperCase());
}
