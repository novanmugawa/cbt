
/**
 * Routes - CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Pengatur navigasi halaman dan pemeriksaan
 * autentikasi serta role pengguna.
 */

import { getSession, getMyProfile } from '../services/authService.js';

/**
 * Daftar route aplikasi.
 *
 * component diisi nama halaman yang nantinya
 * akan dihubungkan dengan page loader.
 */
export const ROUTES = {
    HOME: {
        path: '/',
        name: 'home',
        title: 'Beranda',
        public: true
    },

    LOGIN_STUDENT: {
        path: '/login-peserta',
        name: 'login-student',
        title: 'Login Peserta',
        public: true
    },

    LOGIN_STAFF: {
        path: '/login-petugas',
        name: 'login-staff',
        title: 'Login Petugas',
        public: true
    },

    EXAM_CONFIRMATION: {
        path: '/konfirmasi-ujian',
        name: 'exam-confirmation',
        title: 'Konfirmasi Ujian',
        roles: ['student']
    },

    STUDENT_DASHBOARD: {
        path: '/peserta/dashboard',
        name: 'student-dashboard',
        title: 'Dashboard Peserta',
        roles: ['student']
    },

    EXAM_INSTRUCTIONS: {
        path: '/peserta/petunjuk',
        name: 'exam-instructions',
        title: 'Petunjuk Ujian',
        roles: ['student']
    },

    EXAM_PAGE: {
        path: '/peserta/ujian',
        name: 'exam-page',
        title: 'Halaman Ujian',
        roles: ['student']
    },

    STUDENT_RESULTS: {
        path: '/peserta/hasil',
        name: 'student-results',
        title: 'Hasil Ujian',
        roles: ['student']
    },

    ADMIN_DASHBOARD: {
        path: '/admin/dashboard',
        name: 'admin-dashboard',
        title: 'Dashboard Admin',
        roles: ['admin']
    },

    STUDENT_DATA: {
        path: '/admin/siswa',
        name: 'student-data',
        title: 'Data Siswa',
        roles: ['admin']
    },

    CLASS_DATA: {
        path: '/admin/kelas',
        name: 'class-data',
        title: 'Data Kelas',
        roles: ['admin']
    },

    ADMIN_ROOM_MANAGEMENT: {
        path: '/admin/ruang-ujian',
        name: 'admin-room-management',
        title: 'Manajemen Ruang Ujian',
        roles: ['admin']
    },

    TEACHER_DATA: {
        path: '/admin/guru',
        name: 'teacher-data',
        title: 'Data Guru',
        roles: ['admin']
    },

    SUBJECT_DATA: {
        path: '/admin/mapel',
        name: 'subject-data',
        title: 'Data Mata Pelajaran',
        roles: ['admin']
    },

    QUESTION_BANK: {
        path: '/admin/bank-soal',
        name: 'question-bank',
        title: 'Bank Soal',
        roles: ['admin', 'teacher']
    },

    EXAM_SETTINGS: {
        path: '/admin/pengaturan-ujian',
        name: 'exam-settings',
        title: 'Pengaturan Ujian',
        roles: ['admin']
    },

    ACCOUNT_MANAGEMENT: {
        path: '/admin/manajemen-akun',
        name: 'account-management',
        title: 'Manajemen Akun',
        roles: ['admin']
    },

    TEACHER_DASHBOARD: {
        path: '/guru/dashboard',
        name: 'teacher-dashboard',
        title: 'Dashboard Guru',
        roles: ['teacher']
    },

    TEACHER_EXAMS: {
        path: '/guru/ujian',
        name: 'teacher-exams',
        title: 'Daftar Ujian',
        roles: ['teacher']
    },

    ESSAY_GRADING: {
        path: '/guru/koreksi-esai',
        name: 'essay-grading',
        title: 'Koreksi Esai',
        roles: ['teacher']
    },

    RESULT_ANALYSIS: {
        path: '/guru/analisis-nilai',
        name: 'result-analysis',
        title: 'Analisis Nilai',
        roles: ['teacher', 'admin']
    },

    PROCTOR_DASHBOARD: {
        path: '/proktor/dashboard',
        name: 'proctor-dashboard',
        title: 'Dashboard Proktor',
        roles: ['proctor']
    },

    EXAM_MONITORING: {
        path: '/proktor/monitoring',
        name: 'exam-monitoring',
        title: 'Monitoring Peserta',
        roles: ['proctor']
    },

    PARTICIPANT_DETAIL: {
        path: '/proktor/peserta',
        name: 'participant-detail',
        title: 'Detail Peserta',
        roles: ['proctor']
    },

    VIOLATION_HISTORY: {
        path: '/proktor/pelanggaran',
        name: 'violation-history',
        title: 'Riwayat Pelanggaran',
        roles: ['proctor']
    },

    NOT_FOUND: {
        path: '/404',
        name: 'not-found',
        title: 'Halaman Tidak Ditemukan',
        public: true
    }
};

/**
 * Mengambil seluruh route menjadi array.
 */
export function getAllRoutes() {
    return Object.values(ROUTES);
}

/**
 * Mencari route berdasarkan path.
 */
export function findRoute(pathname) {
    const normalizedPath = normalizePath(pathname);

    return getAllRoutes().find(route => {
        return route.path === normalizedPath;
    }) || ROUTES.NOT_FOUND;
}

/**
 * Menormalkan URL.
 */
function normalizePath(path) {
    if (!path || path === '/') {
        return '/';
    }

    return path
        .split('?')[0]
        .split('#')[0]
        .replace(/\/+$/, '') || '/';
}

/**
 * Menentukan dashboard berdasarkan role.
 */
export function getDashboardPath(role) {
    const dashboards = {
        student: ROUTES.STUDENT_DASHBOARD.path,
        admin: ROUTES.ADMIN_DASHBOARD.path,
        teacher: ROUTES.TEACHER_DASHBOARD.path,
        proctor: ROUTES.PROCTOR_DASHBOARD.path
    };

    return dashboards[role] || ROUTES.HOME.path;
}

/**
 * Memeriksa role pengguna.
 */
export function hasAccess(route, role) {
    if (route.public) {
        return true;
    }

    if (!route.roles || route.roles.length === 0) {
        return true;
    }

    return Boolean(
        role && route.roles.includes(role)
    );
}

/**
 * Mengambil profil pengguna yang sedang login.
 */
async function getAuthenticatedProfile() {
    const session = await getSession();

    if (!session) {
        return null;
    }

    const profile = await getMyProfile();

    if (!profile) {
        return null;
    }

    return {
        session,
        profile,
        role: profile.role
    };
}

/**
 * Memeriksa autentikasi dan hak akses.
 *
 * Hasil:
 * {
 *   allowed: boolean,
 *   redirect: string | null,
 *   user: object | null,
 *   reason: string | null
 * }
 */
export async function checkRouteAccess(route) {
    if (route.public) {
        return {
            allowed: true,
            redirect: null,
            user: null,
            reason: null
        };
    }

    try {
        const auth = await getAuthenticatedProfile();

        if (!auth) {
            return {
                allowed: false,
                redirect: ROUTES.HOME.path,
                user: null,
                reason: 'login_required'
            };
        }

        if (!hasAccess(route, auth.role)) {
            return {
                allowed: false,
                redirect: getDashboardPath(auth.role),
                user: auth.profile,
                reason: 'access_denied'
            };
        }

        return {
            allowed: true,
            redirect: null,
            user: auth.profile,
            reason: null
        };
    } catch (error) {
        console.error('Route access error:', error);

        return {
            allowed: false,
            redirect: ROUTES.HOME.path,
            user: null,
            reason: 'authentication_error'
        };
    }
}

/**
 * Mengubah URL tanpa reload halaman.
 */
export function navigateTo(path, options = {}) {
    const { replace = false } = options;

    if (replace) {
        window.history.replaceState({}, '', path);
    } else {
        window.history.pushState({}, '', path);
    }

    window.dispatchEvent(
        new PopStateEvent('popstate')
    );
}

/**
 * Kembali ke halaman sebelumnya.
 */
export function goBack(fallback = ROUTES.HOME.path) {
    if (window.history.length > 1) {
        window.history.back();
    } else {
        navigateTo(fallback, { replace: true });
    }
}

/**
 * Mendapatkan path aktif.
 */
export function getCurrentPath() {
    return normalizePath(window.location.pathname);
}

/**
 * Memulai listener perubahan URL.
 */
export function onRouteChange(callback) {
    if (typeof callback !== 'function') {
        throw new Error('Callback harus berupa fungsi.');
    }

    const handler = () => {
        callback({
            path: getCurrentPath(),
            route: findRoute(getCurrentPath())
        });
    };

    window.addEventListener('popstate', handler);

    return function removeListener() {
        window.removeEventListener('popstate', handler);
    };
}
