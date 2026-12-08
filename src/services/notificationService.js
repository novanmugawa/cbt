
import { supabase, isSupabaseConfigured } from './supabase.js';

/**
 * NOTIFICATION SERVICE
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Mengelola:
 * - Notifikasi peserta
 * - Notifikasi guru
 * - Notifikasi admin
 * - Notifikasi proktor
 * - Pengumuman sekolah
 * - Status sudah dibaca
 *
 * Operasi sensitif dilakukan melalui Edge Functions.
 */

const NOTIFICATION_FUNCTIONS = {
    LIST: 'notification-list',
    CREATE: 'notification-create',
    MARK_READ: 'notification-mark-read',
    MARK_ALL_READ: 'notification-mark-all-read',
    DELETE: 'notification-delete',
    ANNOUNCEMENT_LIST: 'announcement-list',
    ANNOUNCEMENT_CREATE: 'announcement-create',
    ANNOUNCEMENT_DELETE: 'announcement-delete'
};

const ALLOWED_RECIPIENT_ROLES = [
    'admin',
    'teacher',
    'proctor',
    'student'
];

const ALLOWED_NOTIFICATION_TYPES = [
    'general',
    'exam',
    'schedule',
    'warning',
    'violation',
    'result',
    'system',
    'announcement'
];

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
 * Memanggil Edge Function notifikasi.
 */
async function callNotificationFunction(
    functionName,
    payload = {}
) {
    ensureSupabase();

    const { data, error } = await supabase.functions.invoke(
        functionName,
        {
            body: payload
        }
    );

    if (error) {
        console.error(
            `Notification function error (${functionName}):`,
            error
        );

        throw new Error(
            error.message || 'Gagal menghubungi layanan notifikasi.'
        );
    }

    if (!data) {
        throw new Error('Server tidak memberikan respons.');
    }

    if (data.success === false) {
        throw new Error(
            data.message || 'Operasi notifikasi gagal.'
        );
    }

    return data;
}

/**
 * Validasi ID notifikasi.
 */
function validateNotificationId(id) {
    if (
        id === undefined ||
        id === null ||
        String(id).trim() === ''
    ) {
        throw new Error('ID notifikasi tidak valid.');
    }
}

/**
 * Validasi role penerima.
 */
function validateRecipientRole(role) {
    if (
        role &&
        !ALLOWED_RECIPIENT_ROLES.includes(role)
    ) {
        throw new Error('Role penerima tidak valid.');
    }
}

/**
 * Validasi jenis notifikasi.
 */
function validateNotificationType(type) {
    if (
        type &&
        !ALLOWED_NOTIFICATION_TYPES.includes(type)
    ) {
        throw new Error('Jenis notifikasi tidak valid.');
    }
}

/**
 * Normalisasi notifikasi.
 */
function normalizeNotification(item = {}) {
    return {
        id: item.id || '',
        title: item.title || 'Notifikasi',
        message: item.message || '',
        type: item.type || 'general',
        recipient_role: item.recipient_role || null,
        recipient_id: item.recipient_id || null,
        reference_id: item.reference_id || null,
        is_read: Boolean(item.is_read),
        created_at: item.created_at || null,
        read_at: item.read_at || null,
        sender_name: item.sender_name || ''
    };
}

/**
 * Mengambil notifikasi milik pengguna yang sedang login.
 *
 * Server wajib menentukan identitas pengguna dari
 * JWT, bukan mempercayai recipient_id dari browser.
 */
export async function getMyNotifications(options = {}) {
    const {
        unreadOnly = false,
        type = 'all',
        page = 1,
        limit = 20
    } = options;

    if (type !== 'all') {
        validateNotificationType(type);
    }

    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.LIST,
        {
            unread_only: Boolean(unreadOnly),
            type,
            page: Math.max(1, Number(page) || 1),
            limit: Math.min(100, Math.max(1, Number(limit) || 20))
        }
    );

    const notifications = Array.isArray(result.notifications)
        ? result.notifications
        : [];

    return {
        notifications: notifications.map(normalizeNotification),
        total: Number(result.total || notifications.length),
        unreadCount: Number(result.unread_count || 0),
        page: Math.max(1, Number(page) || 1),
        limit: Math.min(100, Math.max(1, Number(limit) || 20))
    };
}

/**
 * Mengambil notifikasi yang belum dibaca.
 */
export async function getUnreadNotifications(options = {}) {
    const result = await getMyNotifications({
        ...options,
        unreadOnly: true
    });

    return result.notifications;
}

/**
 * Mengambil jumlah notifikasi yang belum dibaca.
 */
export async function getUnreadNotificationCount() {
    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.LIST,
        {
            unread_only: true,
            count_only: true
        }
    );

    return Number(result.unread_count || 0);
}

/**
 * Menandai satu notifikasi sebagai sudah dibaca.
 */
export async function markNotificationAsRead(notificationId) {
    validateNotificationId(notificationId);

    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.MARK_READ,
        {
            notification_id: notificationId
        }
    );

    return {
        success: true,
        message: result.message ||
            'Notifikasi ditandai sudah dibaca.'
    };
}

/**
 * Menandai semua notifikasi sebagai sudah dibaca.
 */
export async function markAllNotificationsAsRead() {
    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.MARK_ALL_READ
    );

    return {
        success: true,
        updated: Number(result.updated || 0),
        message: result.message ||
            'Semua notifikasi sudah ditandai dibaca.'
    };
}

/**
 * Menghapus notifikasi.
 */
export async function deleteNotification(notificationId) {
    validateNotificationId(notificationId);

    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.DELETE,
        {
            notification_id: notificationId
        }
    );

    return {
        success: true,
        message: result.message ||
            'Notifikasi berhasil dihapus.'
    };
}

/**
 * Membuat notifikasi untuk penerima tertentu.
 *
 * Hanya admin/petugas yang berwenang boleh membuat
 * notifikasi. Server wajib memverifikasi hak akses.
 */
export async function createNotification(notificationData = {}) {
    const {
        title,
        message,
        type = 'general',
        recipient_role = null,
        recipient_id = null,
        reference_id = null
    } = notificationData;

    if (!String(title || '').trim()) {
        throw new Error('Judul notifikasi wajib diisi.');
    }

    if (!String(message || '').trim()) {
        throw new Error('Isi notifikasi wajib diisi.');
    }

    validateNotificationType(type);
    validateRecipientRole(recipient_role);

    if (recipient_role && recipient_id) {
        throw new Error(
            'Tentukan penerima berdasarkan role atau ID, bukan keduanya sekaligus.'
        );
    }

    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.CREATE,
        {
            title: String(title).trim(),
            message: String(message).trim(),
            type,
            recipient_role,
            recipient_id,
            reference_id
        }
    );

    return {
        success: true,
        message: result.message ||
            'Notifikasi berhasil dibuat.',
        notification: result.notification
            ? normalizeNotification(result.notification)
            : null
    };
}

/**
 * Mengirim notifikasi kepada semua peserta.
 */
export async function notifyAllStudents(
    title,
    message,
    type = 'general',
    referenceId = null
) {
    return createNotification({
        title,
        message,
        type,
        recipient_role: 'student',
        reference_id: referenceId
    });
}

/**
 * Mengirim notifikasi kepada semua guru.
 */
export async function notifyAllTeachers(
    title,
    message,
    type = 'general'
) {
    return createNotification({
        title,
        message,
        type,
        recipient_role: 'teacher'
    });
}

/**
 * Mengirim notifikasi kepada semua proktor.
 */
export async function notifyAllProctors(
    title,
    message,
    type = 'general'
) {
    return createNotification({
        title,
        message,
        type,
        recipient_role: 'proctor'
    });
}

/**
 * Mengirim notifikasi kepada admin.
 */
export async function notifyAllAdmins(
    title,
    message,
    type = 'general'
) {
    return createNotification({
        title,
        message,
        type,
        recipient_role: 'admin'
    });
}

/**
 * Notifikasi jadwal ujian.
 */
export async function notifyExamSchedule(
    examId,
    examTitle,
    startTime
) {
    if (!examId) {
        throw new Error('ID ujian wajib diisi.');
    }

    const formattedTime = startTime
        ? new Intl.DateTimeFormat('id-ID', {
            dateStyle: 'full',
            timeStyle: 'short',
            timeZone: 'Asia/Jakarta'
        }).format(new Date(startTime))
        : 'Sesuai jadwal';

    return notifyAllStudents(
        'Informasi Jadwal Ujian',
        `Ujian ${examTitle || ''} dijadwalkan pada ${formattedTime}. Silakan persiapkan diri.`,
        'schedule',
        examId
    );
}

/**
 * Notifikasi ujian dimulai.
 */
export async function notifyExamStarted(examId, examTitle) {
    return notifyAllStudents(
        'Ujian Telah Dimulai',
        `Ujian ${examTitle || ''} telah dimulai. Silakan masuk ke sistem CBT ASTS.`,
        'exam',
        examId
    );
}

/**
 * Notifikasi hasil ujian tersedia.
 */
export async function notifyExamResultAvailable(
    studentId,
    examId,
    examTitle
) {
    if (!studentId || !examId) {
        throw new Error(
            'ID peserta dan ID ujian wajib diisi.'
        );
    }

    return createNotification({
        title: 'Hasil Ujian Tersedia',
        message: `Hasil ujian ${examTitle || ''} sudah tersedia.`,
        type: 'result',
        recipient_id: studentId,
        reference_id: examId
    });
}

/**
 * Notifikasi peringatan ujian.
 */
export async function notifyExamWarning(
    studentId,
    examId,
    message
) {
    if (!studentId || !examId) {
        throw new Error(
            'ID peserta dan ID ujian wajib diisi.'
        );
    }

    return createNotification({
        title: 'Peringatan Pelaksanaan Ujian',
        message,
        type: 'warning',
        recipient_id: studentId,
        reference_id: examId
    });
}

/**
 * Notifikasi pelanggaran kepada proktor.
 */
export async function notifyProctorViolation(
    studentName,
    examTitle,
    violationType
) {
    return notifyAllProctors(
        'Aktivitas Peserta Perlu Diperiksa',
        `Terdapat laporan aktivitas dari peserta ${studentName || ''} pada ujian ${examTitle || ''}. Jenis kejadian: ${violationType || 'Tidak diketahui'}.`,
        'violation'
    );
}

/**
 * Mengambil pengumuman aktif.
 */
export async function getAnnouncements(options = {}) {
    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.ANNOUNCEMENT_LIST,
        {
            active_only: options.activeOnly !== false,
            page: Math.max(1, Number(options.page) || 1),
            limit: Math.min(100, Math.max(1, Number(options.limit) || 20))
        }
    );

    return {
        announcements: Array.isArray(result.announcements)
            ? result.announcements
            : [],
        total: Number(result.total || 0)
    };
}

/**
 * Membuat pengumuman sekolah.
 */
export async function createAnnouncement(data = {}) {
    if (!String(data.title || '').trim()) {
        throw new Error('Judul pengumuman wajib diisi.');
    }

    if (!String(data.content || '').trim()) {
        throw new Error('Isi pengumuman wajib diisi.');
    }

    validateRecipientRole(data.target_role);

    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.ANNOUNCEMENT_CREATE,
        {
            title: String(data.title).trim(),
            content: String(data.content).trim(),
            target_role: data.target_role || null,
            publish_at: data.publish_at || null,
            expires_at: data.expires_at || null,
            is_active: data.is_active !== false
        }
    );

    return {
        success: true,
        message: result.message ||
            'Pengumuman berhasil dibuat.',
        announcement: result.announcement || null
    };
}

/**
 * Menghapus pengumuman.
 */
export async function deleteAnnouncement(announcementId) {
    validateNotificationId(announcementId);

    const result = await callNotificationFunction(
        NOTIFICATION_FUNCTIONS.ANNOUNCEMENT_DELETE,
        {
            announcement_id: announcementId
        }
    );

    return {
        success: true,
        message: result.message ||
            'Pengumuman berhasil dihapus.'
    };
}

/**
 * Memulai polling notifikasi.
 *
 * Callback menerima:
 * {
 *   notifications,
 *   unreadCount
 * }
 *
 * Gunakan stop() saat halaman ditutup.
 */
export function startNotificationPolling(
    callback,
    intervalMs = 30000
) {
    if (typeof callback !== 'function') {
        throw new Error('Callback notifikasi wajib berupa fungsi.');
    }

    const safeInterval = Math.max(
        15000,
        Math.min(300000, Number(intervalMs) || 30000)
    );

    let stopped = false;
    let running = false;
    let timeoutId = null;

    const poll = async () => {
        if (stopped || running) {
            return;
        }

        running = true;

        try {
            const result = await getMyNotifications({
                page: 1,
                limit: 20
            });

            if (!stopped) {
                callback({
                    notifications: result.notifications,
                    unreadCount: result.unreadCount
                });
            }
        } catch (error) {
            console.error(
                'Gagal memperbarui notifikasi:',
                error
            );
        } finally {
            running = false;

            if (!stopped) {
                timeoutId = setTimeout(poll, safeInterval);
            }
        }
    };

    poll();

    return {
        stop() {
            stopped = true;

            if (timeoutId !== null) {
                clearTimeout(timeoutId);
            }
        }
    };
}

/**
 * Membuat teks waktu relatif.
 */
export function getRelativeNotificationTime(value) {
    if (!value) {
        return '-';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '-';
    }

    const seconds = Math.floor(
        (Date.now() - date.getTime()) / 1000
    );

    if (seconds < 0) {
        return 'Akan datang';
    }

    if (seconds < 60) {
        return 'Baru saja';
    }

    const minutes = Math.floor(seconds / 60);

    if (minutes < 60) {
        return `${minutes} menit yang lalu`;
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
        return `${hours} jam yang lalu`;
    }

    const days = Math.floor(hours / 24);

    if (days < 7) {
        return `${days} hari yang lalu`;
    }

    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeZone: 'Asia/Jakarta'
    }).format(date);
}

/**
 * Label jenis notifikasi untuk UI.
 */
export function getNotificationTypeLabel(type) {
    const labels = {
        general: 'Umum',
        exam: 'Ujian',
        schedule: 'Jadwal',
        warning: 'Peringatan',
        violation: 'Pelanggaran',
        result: 'Hasil Ujian',
        system: 'Sistem',
        announcement: 'Pengumuman'
    };

    return labels[type] || 'Notifikasi';
}
