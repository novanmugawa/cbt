
import { supabase, isSupabaseConfigured } from './supabase.js';

/**
 * SETTINGS SERVICE
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Mengelola pengaturan sistem dan konfigurasi ujian.
 * Seluruh perubahan pengaturan dilakukan melalui
 * Supabase Edge Functions.
 */

const SETTINGS_FUNCTIONS = {
    GET_SYSTEM: 'admin-get-settings',
    SAVE_SYSTEM: 'admin-save-settings',
    GET_EXAM: 'admin-get-exam-settings',
    SAVE_EXAM: 'admin-save-exam-settings'
};

/**
 * Pengaturan awal aplikasi.
 */
export const DEFAULT_SYSTEM_SETTINGS = {
    school_name: 'SMK Muhammadiyah 3 Wates',
    school_address: '',
    school_email: '',
    school_phone: '',
    school_logo: '',
    application_name: 'CBT ASTS',
    academic_year: '2026/2027',
    semester: 'Genap',
    timezone: 'Asia/Jakarta',
    language: 'id',
    maintenance_mode: false,
    allow_student_login: true,
    allow_staff_login: true,
    show_school_logo: true,
    show_exam_results: true
};

/**
 * Pengaturan awal pelaksanaan ujian.
 */
export const DEFAULT_EXAM_SETTINGS = {
    heartbeat_seconds: 20,
    max_violations: 3,
    connection_timeout_seconds: 60,
    autosave_enabled: true,
    autosave_storage: 'indexeddb',
    randomize_questions: true,
    randomize_options: true,
    require_fullscreen: true,
    allow_resume: true,
    show_timer: true,
    show_question_navigation: true,
    submit_when_time_expires: true,
    allow_manual_submit: true,
    show_result_immediately: false
};

/**
 * Memastikan Supabase tersedia.
 */
function ensureSupabase() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error(
            'Supabase belum dikonfigurasi. Periksa file .env.'
        );
    }
}

/**
 * Memanggil Edge Function.
 */
async function callSettingsFunction(functionName, payload = {}) {
    ensureSupabase();

    const { data, error } = await supabase.functions.invoke(
        functionName,
        {
            body: payload
        }
    );

    if (error) {
        console.error(
            `Settings function error (${functionName}):`,
            error
        );

        throw new Error(
            error.message || 'Gagal menghubungi layanan pengaturan.'
        );
    }

    if (!data) {
        throw new Error('Server tidak memberikan respons.');
    }

    if (data.success === false) {
        throw new Error(
            data.message || 'Operasi pengaturan gagal.'
        );
    }

    return data;
}

/**
 * Menggabungkan pengaturan dari server dengan nilai default.
 */
function normalizeSystemSettings(settings = {}) {
    return {
        ...DEFAULT_SYSTEM_SETTINGS,
        ...settings
    };
}

/**
 * Normalisasi pengaturan ujian.
 */
function normalizeExamSettings(settings = {}) {
    return {
        ...DEFAULT_EXAM_SETTINGS,
        ...settings
    };
}

/**
 * Mengambil pengaturan umum sistem.
 */
export async function getSystemSettings() {
    const result = await callSettingsFunction(
        SETTINGS_FUNCTIONS.GET_SYSTEM
    );

    return normalizeSystemSettings(
        result.settings || {}
    );
}

/**
 * Menyimpan pengaturan umum sistem.
 */
export async function saveSystemSettings(settings = {}) {
    if (!settings || typeof settings !== 'object') {
        throw new Error('Data pengaturan tidak valid.');
    }

    const validated = validateSystemSettings(settings);

    const result = await callSettingsFunction(
        SETTINGS_FUNCTIONS.SAVE_SYSTEM,
        {
            settings: validated
        }
    );

    return {
        success: true,
        message: result.message ||
            'Pengaturan sistem berhasil disimpan.',
        settings: normalizeSystemSettings(
            result.settings || validated
        )
    };
}

/**
 * Validasi pengaturan umum sistem.
 */
export function validateSystemSettings(settings = {}) {
    const data = {
        ...DEFAULT_SYSTEM_SETTINGS,
        ...settings
    };

    const errors = [];

    if (!String(data.school_name || '').trim()) {
        errors.push('Nama sekolah wajib diisi.');
    }

    if (!String(data.application_name || '').trim()) {
        errors.push('Nama aplikasi wajib diisi.');
    }

    if (!/^\d{4}\/\d{4}$/.test(data.academic_year)) {
        errors.push(
            'Format tahun pelajaran harus YYYY/YYYY.'
        );
    }

    if (!['Ganjil', 'Genap'].includes(data.semester)) {
        errors.push(
            'Semester harus Ganjil atau Genap.'
        );
    }

    if (!String(data.timezone || '').trim()) {
        errors.push('Zona waktu wajib diisi.');
    }

    if (errors.length > 0) {
        throw new Error(errors.join('\n'));
    }

    return {
        school_name: String(data.school_name).trim(),
        school_address: String(data.school_address || '').trim(),
        school_email: String(data.school_email || '').trim(),
        school_phone: String(data.school_phone || '').trim(),
        school_logo: String(data.school_logo || '').trim(),
        application_name: String(data.application_name).trim(),
        academic_year: data.academic_year,
        semester: data.semester,
        timezone: data.timezone,
        language: data.language,
        maintenance_mode: Boolean(data.maintenance_mode),
        allow_student_login: Boolean(data.allow_student_login),
        allow_staff_login: Boolean(data.allow_staff_login),
        show_school_logo: Boolean(data.show_school_logo),
        show_exam_results: Boolean(data.show_exam_results)
    };
}

/**
 * Mengambil pengaturan ujian.
 *
 * Jika examId diberikan, server mengambil pengaturan
 * khusus ujian tersebut.
 */
export async function getExamSettings(examId = null) {
    const result = await callSettingsFunction(
        SETTINGS_FUNCTIONS.GET_EXAM,
        {
            exam_id: examId
        }
    );

    return normalizeExamSettings(
        result.settings || {}
    );
}

/**
 * Menyimpan pengaturan ujian.
 */
export async function saveExamSettings(
    settings = {},
    examId = null
) {
    const validated = validateExamSettings(settings);

    const result = await callSettingsFunction(
        SETTINGS_FUNCTIONS.SAVE_EXAM,
        {
            exam_id: examId,
            settings: validated
        }
    );

    return {
        success: true,
        message: result.message ||
            'Pengaturan ujian berhasil disimpan.',
        settings: normalizeExamSettings(
            result.settings || validated
        )
    };
}

/**
 * Validasi pengaturan pelaksanaan ujian.
 */
export function validateExamSettings(settings = {}) {
    const data = {
        ...DEFAULT_EXAM_SETTINGS,
        ...settings
    };

    const errors = [];

    const heartbeat = Number(data.heartbeat_seconds);
    const maxViolations = Number(data.max_violations);
    const timeout = Number(data.connection_timeout_seconds);

    if (
        !Number.isInteger(heartbeat) ||
        heartbeat < 10 ||
        heartbeat > 120
    ) {
        errors.push(
            'Heartbeat harus antara 10 sampai 120 detik.'
        );
    }

    if (
        !Number.isInteger(maxViolations) ||
        maxViolations < 0 ||
        maxViolations > 20
    ) {
        errors.push(
            'Batas pelanggaran harus antara 0 sampai 20.'
        );
    }

    if (
        !Number.isInteger(timeout) ||
        timeout < heartbeat * 2 ||
        timeout > 600
    ) {
        errors.push(
            'Batas koneksi tidak valid. Minimal dua kali interval heartbeat.'
        );
    }

    if (data.autosave_storage !== 'indexeddb') {
        errors.push(
            'Penyimpanan sementara jawaban harus menggunakan IndexedDB.'
        );
    }

    if (errors.length > 0) {
        throw new Error(errors.join('\n'));
    }

    return {
        heartbeat_seconds: heartbeat,
        max_violations: maxViolations,
        connection_timeout_seconds: timeout,
        autosave_enabled: Boolean(data.autosave_enabled),
        autosave_storage: 'indexeddb',
        randomize_questions: Boolean(data.randomize_questions),
        randomize_options: Boolean(data.randomize_options),
        require_fullscreen: Boolean(data.require_fullscreen),
        allow_resume: Boolean(data.allow_resume),
        show_timer: Boolean(data.show_timer),
        show_question_navigation: Boolean(
            data.show_question_navigation
        ),
        submit_when_time_expires: Boolean(
            data.submit_when_time_expires
        ),
        allow_manual_submit: Boolean(data.allow_manual_submit),
        show_result_immediately: Boolean(
            data.show_result_immediately
        )
    };
}

/**
 * Mengambil konfigurasi identitas sekolah.
 */
export async function getSchoolIdentity() {
    const settings = await getSystemSettings();

    return {
        name: settings.school_name,
        address: settings.school_address,
        email: settings.school_email,
        phone: settings.school_phone,
        logo: settings.school_logo
    };
}

/**
 * Mengambil informasi tahun pelajaran aktif.
 */
export async function getAcademicPeriod() {
    const settings = await getSystemSettings();

    return {
        academic_year: settings.academic_year,
        semester: settings.semester,
        timezone: settings.timezone
    };
}

/**
 * Memeriksa apakah login peserta diizinkan.
 */
export async function isStudentLoginAllowed() {
    const settings = await getSystemSettings();

    return (
        settings.allow_student_login === true &&
        settings.maintenance_mode !== true
    );
}

/**
 * Memeriksa apakah login petugas diizinkan.
 *
 * Kebijakan akses admin saat maintenance tetap harus
 * ditentukan dan ditegakkan oleh backend.
 */
export async function isStaffLoginAllowed() {
    const settings = await getSystemSettings();

    return (
        settings.allow_staff_login === true &&
        settings.maintenance_mode !== true
    );
}

/**
 * Memeriksa mode pemeliharaan sistem.
 */
export async function isMaintenanceMode() {
    const settings = await getSystemSettings();

    return settings.maintenance_mode === true;
}

/**
 * Mengambil nilai konfigurasi ujian dengan aman.
 */
export async function getExamSetting(key, examId = null) {
    const allowedKeys = Object.keys(DEFAULT_EXAM_SETTINGS);

    if (!allowedKeys.includes(key)) {
        throw new Error(
            `Pengaturan ujian "${key}" tidak dikenal.`
        );
    }

    const settings = await getExamSettings(examId);

    return settings[key];
}

/**
 * Mengambil pengaturan lengkap untuk inisialisasi aplikasi.
 */
export async function getApplicationSettings() {
    const [system, exam] = await Promise.all([
        getSystemSettings(),
        getExamSettings()
    ]);

    return {
        system,
        exam,
        school: {
            name: system.school_name,
            address: system.school_address,
            logo: system.school_logo
        },
        academic: {
            year: system.academic_year,
            semester: system.semester
        }
    };
}
