
import { supabase, isSupabaseConfigured } from './supabase.js';

/**
 * DASHBOARD SERVICE
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Mengambil data statistik untuk:
 * - Admin
 * - Guru
 * - Proktor
 *
 * Hak akses data tetap dikendalikan oleh RLS
 * dan Supabase Edge Functions.
 */

const DASHBOARD_FUNCTIONS = {
    ADMIN: 'staff-dashboard-data',
    TEACHER: 'staff-dashboard-data',
    PROCTOR: 'staff-dashboard-data'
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
 * Memanggil Edge Function dashboard.
 */
async function callDashboardFunction(functionName, payload = {}) {
    ensureSupabase();

    const { data, error } = await supabase.functions.invoke(
        functionName,
        {
            body: payload
        }
    );

    if (error) {
        console.error(
            `Dashboard function error (${functionName}):`,
            error
        );

        throw new Error(
            error.message || 'Gagal mengambil data dashboard.'
        );
    }

    if (!data) {
        throw new Error('Server tidak memberikan respons.');
    }

    if (data.success === false) {
        throw new Error(
            data.message || 'Gagal memuat dashboard.'
        );
    }

    return data;
}

/**
 * Normalisasi angka.
 */
function numberValue(value) {
    const number = Number(value);

    return Number.isFinite(number) ? number : 0;
}

/**
 * Normalisasi statistik umum.
 */
function normalizeStats(stats = {}) {
    return {
        totalStudents: numberValue(stats.totalStudents),
        activeStudents: numberValue(stats.activeStudents),
        inactiveStudents: numberValue(stats.inactiveStudents),
        totalTeachers: numberValue(stats.totalTeachers),
        totalProctors: numberValue(stats.totalProctors),
        totalClasses: numberValue(stats.totalClasses),
        totalSubjects: numberValue(stats.totalSubjects),
        totalQuestions: numberValue(stats.totalQuestions),
        totalExams: numberValue(stats.totalExams),
        activeExams: numberValue(stats.activeExams),
        upcomingExams: numberValue(stats.upcomingExams),
        completedExams: numberValue(stats.completedExams),
        totalSessions: numberValue(stats.totalSessions),
        activeSessions: numberValue(stats.activeSessions),
        submittedSessions: numberValue(stats.submittedSessions),
        disconnectedSessions: numberValue(stats.disconnectedSessions),
        totalViolations: numberValue(stats.totalViolations),
        totalResults: numberValue(stats.totalResults),
        averageScore: numberValue(stats.averageScore),
        passedStudents: numberValue(stats.passedStudents),
        failedStudents: numberValue(stats.failedStudents),
        pendingEssayGrading: numberValue(stats.pendingEssayGrading)
    };
}

/**
 * Normalisasi aktivitas.
 */
function normalizeActivity(activity = {}) {
    return {
        id: activity.id || '',
        action: activity.action || '',
        entity_table: activity.entity_table || activity.entity_type || '',
        title: activity.title || activity.action || 'Aktivitas sistem',
        description: activity.description || '',
        category: activity.category || activity.entity_table || activity.entity_type || 'general',
        actor_name: activity.actor_name || '',
        actor_role: activity.actor_role || '',
        created_at: activity.created_at || null,
        status: activity.status || 'info'
    };
}

/**
 * Normalisasi data peserta.
 */
function normalizeParticipant(item = {}) {
    return {
        student_id: item.student_id || '',
        session_id: item.session_id || '',
        student_name: item.student_name || '',
        nis: item.nis || '',
        class_name: item.class_name || '',
        exam_title: item.exam_title || '',
        subject_name: item.subject_name || '',
        status: item.status || 'waiting',
        connection_status: item.connection_status || 'unknown',
        progress: numberValue(item.progress),
        answered_questions: numberValue(item.answered_questions),
        total_questions: numberValue(item.total_questions),
        violation_count: numberValue(item.violation_count),
        last_seen: item.last_seen || null
    };
}

/**
 * Mengambil dashboard Admin.
 */
export async function getAdminDashboard() {
    const result = await callDashboardFunction(
        DASHBOARD_FUNCTIONS.ADMIN
    );

    const data = result.data || result;

    return {
        stats: normalizeStats(data.stats || {}),
        activities: Array.isArray(data.activities)
            ? data.activities.map(normalizeActivity)
            : [],
        recentExams: Array.isArray(data.recent_exams)
            ? data.recent_exams
            : [],
        recentResults: Array.isArray(data.recent_results)
            ? data.recent_results
            : [],
        academicPeriod: data.academic_period || null,
        updatedAt: data.updated_at || new Date().toISOString()
    };
}

/**
 * Mengambil dashboard Guru.
 */
export async function getTeacherDashboard() {
    const result = await callDashboardFunction(
        DASHBOARD_FUNCTIONS.TEACHER
    );

    const data = result.data || result;

    return {
        stats: normalizeStats(data.stats || {}),
        assignedExams: Array.isArray(data.assigned_exams)
            ? data.assigned_exams
            : [],
        pendingEssays: Array.isArray(data.pending_essays)
            ? data.pending_essays
            : [],
        recentResults: Array.isArray(data.recent_results)
            ? data.recent_results
            : [],
        activities: Array.isArray(data.activities)
            ? data.activities.map(normalizeActivity)
            : [],
        updatedAt: data.updated_at || new Date().toISOString()
    };
}

/**
 * Mengambil dashboard Proktor.
 */
export async function getProctorDashboard() {
    const result = await callDashboardFunction(
        DASHBOARD_FUNCTIONS.PROCTOR
    );

    const data = result.data || result;

    const stats = data.stats || {};

    return {
        stats: {
            totalParticipants: numberValue(
                stats.totalParticipants
            ),
            activeParticipants: numberValue(
                stats.activeParticipants
            ),
            completedParticipants: numberValue(
                stats.completedParticipants
            ),
            disconnectedParticipants: numberValue(
                stats.disconnectedParticipants
            ),
            waitingParticipants: numberValue(
                stats.waitingParticipants
            ),
            totalViolations: numberValue(
                stats.totalViolations
            )
        },
        participants: Array.isArray(data.participants)
            ? data.participants.map(normalizeParticipant)
            : [],
        activities: Array.isArray(data.activities)
            ? data.activities.map(normalizeActivity)
            : [],
        updatedAt: data.updated_at || new Date().toISOString()
    };
}

/**
 * Mengambil statistik ringkas seluruh sistem.
 *
 * Gunakan hanya pada dashboard Admin.
 */
export async function getSystemOverview() {
    const dashboard = await getAdminDashboard();

    const stats = dashboard.stats;

    return {
        totalUsers:
            stats.totalStudents +
            stats.totalTeachers +
            stats.totalProctors,
        totalStudents: stats.totalStudents,
        totalTeachers: stats.totalTeachers,
        totalProctors: stats.totalProctors,
        totalClasses: stats.totalClasses,
        totalExams: stats.totalExams,
        activeExams: stats.activeExams,
        totalQuestions: stats.totalQuestions,
        totalSessions: stats.totalSessions,
        totalViolations: stats.totalViolations
    };
}

/**
 * Mengambil statistik peserta ujian.
 */
export async function getExamParticipantStatistics(examId) {
    if (!examId) {
        throw new Error('ID ujian wajib diisi.');
    }

    const result = await callDashboardFunction(
        DASHBOARD_FUNCTIONS.PROCTOR,
        {
            action: 'exam_statistics',
            exam_id: examId
        }
    );

    const stats = result.stats || {};

    return {
        total: numberValue(stats.total),
        waiting: numberValue(stats.waiting),
        active: numberValue(stats.active),
        submitted: numberValue(stats.submitted),
        disconnected: numberValue(stats.disconnected),
        violations: numberValue(stats.violations),
        averageProgress: numberValue(stats.averageProgress)
    };
}

/**
 * Mengambil ringkasan penilaian guru.
 */
export async function getTeacherScoreSummary(options = {}) {
    const result = await callDashboardFunction(
        DASHBOARD_FUNCTIONS.TEACHER,
        {
            action: 'score_summary',
            exam_id: options.examId || null,
            class_id: options.classId || null,
            subject_id: options.subjectId || null
        }
    );

    const summary = result.summary || {};

    return {
        totalResults: numberValue(summary.totalResults),
        gradedResults: numberValue(summary.gradedResults),
        pendingResults: numberValue(summary.pendingResults),
        averageScore: numberValue(summary.averageScore),
        highestScore: numberValue(summary.highestScore),
        lowestScore: numberValue(summary.lowestScore),
        passedStudents: numberValue(summary.passedStudents),
        failedStudents: numberValue(summary.failedStudents),
        pendingEssayGrading: numberValue(
            summary.pendingEssayGrading
        )
    };
}

/**
 * Mengambil aktivitas terbaru.
 */
export async function getDashboardActivities(
    role = 'admin',
    limit = 10
) {
    const allowedRoles = ['admin', 'teacher', 'proctor'];

    if (!allowedRoles.includes(role)) {
        throw new Error('Role dashboard tidak valid.');
    }

    const functions = {
        admin: DASHBOARD_FUNCTIONS.ADMIN,
        teacher: DASHBOARD_FUNCTIONS.TEACHER,
        proctor: DASHBOARD_FUNCTIONS.PROCTOR
    };

    const result = await callDashboardFunction(
        functions[role],
        {
            action: 'activities',
            limit: Math.min(50, Math.max(1, Number(limit) || 10))
        }
    );

    const activities = result.activities || [];

    return Array.isArray(activities)
        ? activities.map(normalizeActivity)
        : [];
}

/**
 * Menghitung persentase progres ujian.
 */
export function calculateExamProgress(
    answered,
    total
) {
    const answeredCount = numberValue(answered);
    const totalCount = numberValue(total);

    if (totalCount <= 0) {
        return 0;
    }

    return Math.max(
        0,
        Math.min(
            100,
            Math.round(
                answeredCount / totalCount * 100
            )
        )
    );
}

/**
 * Menghitung persentase kehadiran/koneksi peserta.
 */
export function calculateConnectionRate(
    active,
    total
) {
    const activeCount = numberValue(active);
    const totalCount = numberValue(total);

    if (totalCount <= 0) {
        return 0;
    }

    return Math.round(
        activeCount / totalCount * 100
    );
}

/**
 * Menghitung tingkat kelulusan.
 */
export function calculatePassingRate(
    passed,
    totalGraded
) {
    const passedCount = numberValue(passed);
    const gradedCount = numberValue(totalGraded);

    if (gradedCount <= 0) {
        return 0;
    }

    return Math.round(
        passedCount / gradedCount * 100
    );
}

/**
 * Memformat angka untuk tampilan dashboard.
 */
export function formatDashboardNumber(value) {
    return numberValue(value).toLocaleString('id-ID');
}

/**
 * Memformat waktu pembaruan dashboard.
 */
export function formatDashboardTime(value) {
    if (!value) {
        return '-';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '-';
    }

    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'short',
        timeStyle: 'medium',
        timeZone: 'Asia/Jakarta'
    }).format(date);
}
