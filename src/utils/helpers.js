
/**
 * Helpers - CBT ASTS
 * Fungsi bantuan umum aplikasi.
 */

/**
 * Format tanggal Indonesia.
 * Contoh: 8 Desember 2026
 */
export function formatDate(
    date,
    options = {}
) {
    if (!date) return '-';

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
        return '-';
    }

    return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
        ...options
    }).format(parsedDate);
}

/**
 * Format tanggal dan waktu.
 * Contoh: 8 Desember 2026, 09.30
 */
export function formatDateTime(date) {
    if (!date) return '-';

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
        return '-';
    }

    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Jakarta'
    }).format(parsedDate);
}

/**
 * Format waktu menjadi HH.MM.
 */
export function formatTime(date) {
    if (!date) return '-';

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
        return '-';
    }

    return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Jakarta'
    }).format(parsedDate);
}

/**
 * Format hitung mundur ujian.
 * Input dalam detik.
 * Contoh: 01:25:30
 */
export function formatCountdown(totalSeconds) {
    const seconds = Math.max(
        0,
        Math.floor(Number(totalSeconds) || 0)
    );

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;

    return [
        hours,
        minutes,
        remainingSeconds
    ]
        .map(value => String(value).padStart(2, '0'))
        .join(':');
}

/**
 * Format angka dengan pemisah ribuan Indonesia.
 */
export function formatNumber(
    value,
    maximumFractionDigits = 0
) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return '0';
    }

    return new Intl.NumberFormat('id-ID', {
        maximumFractionDigits
    }).format(number);
}

/**
 * Format nilai ujian.
 * Contoh: 85,50
 */
export function formatScore(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return '0';
    }

    return new Intl.NumberFormat('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(number);
}

/**
 * Membuat ID unik.
 */
export function generateId() {
    if (
        typeof crypto !== 'undefined' &&
        typeof crypto.randomUUID === 'function'
    ) {
        return crypto.randomUUID();
    }

    throw new Error(
        'Browser tidak mendukung pembuatan ID unik.'
    );
}

/**
 * Membersihkan teks dari spasi berlebih.
 */
export function cleanText(value) {
    if (typeof value !== 'string') {
        return '';
    }

    return value
        .trim()
        .replace(/\s+/g, ' ');
}

/**
 * Membatasi panjang teks.
 */
export function truncateText(
    value,
    maxLength = 100
) {
    const text = cleanText(value);

    if (text.length <= maxLength) {
        return text;
    }

    return text.slice(0, maxLength).trimEnd() + '...';
}

/**
 * Mengubah ukuran file ke format yang mudah dibaca.
 */
export function formatFileSize(bytes) {
    const size = Number(bytes);

    if (!Number.isFinite(size) || size < 0) {
        return '0 B';
    }

    if (size < 1024) {
        return `${size} B`;
    }

    if (size < 1024 * 1024) {
        return `${(size / 1024).toFixed(2)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Memeriksa koneksi internet browser.
 */
export function isOnline() {
    return typeof navigator !== 'undefined'
        ? navigator.onLine
        : false;
}

/**
 * Memeriksa apakah nilai kosong.
 */
export function isEmpty(value) {
    if (value === null || value === undefined) {
        return true;
    }

    if (typeof value === 'string') {
        return value.trim().length === 0;
    }

    if (Array.isArray(value)) {
        return value.length === 0;
    }

    if (
        typeof value === 'object' &&
        !(value instanceof Date)
    ) {
        return Object.keys(value).length === 0;
    }

    return false;
}

/**
 * Menunda eksekusi program.
 */
export function delay(milliseconds = 500) {
    return new Promise(resolve => {
        setTimeout(resolve, milliseconds);
    });
}

/**
 * Mengubah teks menjadi format slug.
 * Contoh: "Dasar Jaringan Komputer"
 * menjadi: "dasar-jaringan-komputer"
 */
export function slugify(value) {
    return cleanText(value)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

/**
 * Mendapatkan awal dan akhir hari.
 */
export function getDayRange(date = new Date()) {
    const start = new Date(date);
    const end = new Date(date);

    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);

    return {
        start,
        end
    };
}

/**
 * Menghitung persentase.
 */
export function calculatePercentage(
    value,
    total
) {
    const current = Number(value);
    const maximum = Number(total);

    if (
        !Number.isFinite(current) ||
        !Number.isFinite(maximum) ||
        maximum <= 0
    ) {
        return 0;
    }

    return Number(
        ((current / maximum) * 100).toFixed(2)
    );
}

/**
 * Memastikan angka berada dalam rentang tertentu.
 */
export function clamp(
    value,
    minimum,
    maximum
) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return minimum;
    }

    return Math.min(
        maximum,
        Math.max(minimum, number)
    );
}

/**
 * Mengambil pesan error yang mudah dipahami.
 */
export function getErrorMessage(
    error,
    fallback = 'Terjadi kesalahan. Silakan coba kembali.'
) {
    if (!error) return fallback;

    if (typeof error === 'string') {
        return error;
    }

    return error.message || fallback;
}
