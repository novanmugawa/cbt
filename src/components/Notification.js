
/**
 * Notification Component - CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Notifikasi untuk peserta, admin, guru, dan proktor.
 */

let notificationContainer = null;

const activeNotifications = new Map();

const DEFAULT_DURATION = 4000;

/**
 * Memastikan container notifikasi tersedia.
 */
function getContainer() {
    if (notificationContainer?.isConnected) {
        return notificationContainer;
    }

    notificationContainer = document.getElementById(
        'notification-container'
    );

    if (!notificationContainer) {
        notificationContainer = document.createElement('div');

        notificationContainer.id = 'notification-container';

        notificationContainer.className =
            'cbt-notification-container';

        notificationContainer.setAttribute(
            'aria-label',
            'Notifikasi aplikasi'
        );

        notificationContainer.setAttribute(
            'aria-live',
            'polite'
        );

        notificationContainer.setAttribute(
            'aria-relevant',
            'additions text'
        );

        document.body.appendChild(notificationContainer);
    }

    return notificationContainer;
}

/**
 * Ikon berdasarkan tipe notifikasi.
 */
function getNotificationIcon(type) {
    const icons = {
        success: '✓',
        error: '×',
        warning: '!',
        info: 'i'
    };

    return icons[type] || icons.info;
}

/**
 * Membuat elemen HTML.
 */
function createElement(tag, className, text = '') {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text) {
        element.textContent = text;
    }

    return element;
}

/**
 * Menampilkan notifikasi.
 *
 * Contoh:
 * showNotification('Berhasil login!', 'success');
 */
export function showNotification(
    message,
    type = 'info',
    duration = DEFAULT_DURATION,
    options = {}
) {
    if (!message) {
        return null;
    }

    const validTypes = [
        'success',
        'error',
        'warning',
        'info'
    ];

    if (!validTypes.includes(type)) {
        type = 'info';
    }

    const {
        title = '',
        closable = true,
        id = null
    } = options;

    const container = getContainer();

    const notificationId = id ||
        `notification-${crypto.randomUUID?.() || Date.now()}`;

    // Hindari notifikasi dengan ID yang sama.
    if (activeNotifications.has(notificationId)) {
        removeNotification(notificationId);
    }

    const notification = createElement(
        'div',
        `cbt-notification cbt-notification-${type}`
    );

    notification.dataset.notificationId = notificationId;

    notification.setAttribute(
        'role',
        type === 'error' ? 'alert' : 'status'
    );

    const icon = createElement(
        'div',
        'cbt-notification-icon',
        getNotificationIcon(type)
    );

    const content = createElement(
        'div',
        'cbt-notification-content'
    );

    if (title) {
        const heading = createElement(
            'strong',
            'cbt-notification-title',
            title
        );

        content.appendChild(heading);
    }

    const messageElement = createElement(
        'p',
        'cbt-notification-message',
        String(message)
    );

    content.appendChild(messageElement);

    notification.appendChild(icon);
    notification.appendChild(content);

    if (closable) {
        const closeButton = createElement(
            'button',
            'cbt-notification-close',
            '×'
        );

        closeButton.type = 'button';
        closeButton.setAttribute(
            'aria-label',
            'Tutup notifikasi'
        );

        closeButton.addEventListener('click', () => {
            removeNotification(notificationId);
        });

        notification.appendChild(closeButton);
    }

    container.appendChild(notification);

    // Animasi masuk.
    requestAnimationFrame(() => {
        notification.classList.add('is-visible');
    });

    let timeoutId = null;

    if (duration > 0) {
        timeoutId = window.setTimeout(() => {
            removeNotification(notificationId);
        }, duration);
    }

    activeNotifications.set(notificationId, {
        element: notification,
        timeoutId
    });

    return notificationId;
}

/**
 * Menghapus notifikasi.
 */
export function removeNotification(id) {
    const item = activeNotifications.get(id);

    if (!item) {
        return;
    }

    if (item.timeoutId) {
        clearTimeout(item.timeoutId);
    }

    item.element.classList.remove('is-visible');
    item.element.classList.add('is-removing');

    window.setTimeout(() => {
        item.element.remove();
    }, 250);

    activeNotifications.delete(id);
}

/**
 * Menghapus seluruh notifikasi.
 */
export function clearNotifications() {
    for (const id of activeNotifications.keys()) {
        removeNotification(id);
    }
}

/**
 * Notifikasi berhasil.
 */
export function notifySuccess(message, options = {}) {
    return showNotification(
        message,
        'success',
        options.duration ?? DEFAULT_DURATION,
        {
            title: options.title || 'Berhasil',
            ...options
        }
    );
}

/**
 * Notifikasi gagal.
 */
export function notifyError(message, options = {}) {
    return showNotification(
        message,
        'error',
        options.duration ?? 5000,
        {
            title: options.title || 'Terjadi Kesalahan',
            ...options
        }
    );
}

/**
 * Notifikasi peringatan.
 */
export function notifyWarning(message, options = {}) {
    return showNotification(
        message,
        'warning',
        options.duration ?? 5000,
        {
            title: options.title || 'Peringatan',
            ...options
        }
    );
}

/**
 * Notifikasi informasi.
 */
export function notifyInfo(message, options = {}) {
    return showNotification(
        message,
        'info',
        options.duration ?? DEFAULT_DURATION,
        {
            title: options.title || 'Informasi',
            ...options
        }
    );
}

/**
 * Menampilkan notifikasi koneksi internet.
 */
export function notifyConnectionStatus(isOnline) {
    if (isOnline) {
        return notifySuccess(
            'Koneksi internet telah kembali.',
            {
                title: 'Online',
                duration: 3500,
                id: 'connection-status'
            }
        );
    }

    return notifyWarning(
        'Koneksi internet terputus. Jawaban lokal tetap tersimpan selama browser dan perangkat tersedia.',
        {
            title: 'Koneksi Terputus',
            duration: 0,
            id: 'connection-status'
        }
    );
}

/**
 * Menampilkan notifikasi pelanggaran ujian.
 */
export function notifyExamViolation(
    violationCount,
    maxViolations = 3
) {
    const remaining = Math.max(
        0,
        maxViolations - violationCount
    );

    if (remaining === 0) {
        return notifyError(
            'Batas pelanggaran telah tercapai. Hubungi pengawas ujian.',
            {
                title: 'Batas Pelanggaran',
                duration: 0
            }
        );
    }

    return notifyWarning(
        `Pelanggaran terdeteksi. Sisa toleransi: ${remaining} dari ${maxViolations}.`,
        {
            title: 'Peringatan Ujian',
            duration: 6000
        }
    );
}

/**
 * Mendapatkan jumlah notifikasi aktif.
 */
export function getActiveNotificationCount() {
    return activeNotifications.size;
}
