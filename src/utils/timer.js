
/**
 * Timer Utilities - CBT ASTS
 *
 * Pengatur waktu ujian.
 *
 * Acuan waktu utama berasal dari server,
 * bukan jam perangkat peserta.
 */

import { formatCountdown } from './helpers.js';

/**
 * Mengambil waktu server melalui HTTP Date header.
 *
 * Endpoint harus mengembalikan header Date.
 * Jika gagal, fungsi menggunakan waktu lokal
 * hanya sebagai fallback sementara.
 */
export async function getServerTime() {
    try {
        const response = await fetch(
            'https://www.google.com/generate_204',
            {
                method: 'HEAD',
                cache: 'no-store'
            }
        );

        const dateHeader = response.headers.get('Date');

        if (dateHeader) {
            return new Date(dateHeader);
        }
    } catch (error) {
        console.warn(
            'Tidak dapat mengambil waktu referensi jaringan.',
            error
        );
    }

    return new Date();
}

/**
 * Membuat sinkronisasi waktu menggunakan
 * waktu server yang diberikan backend.
 *
 * serverTime harus berupa ISO timestamp.
 */
export function createServerClock(serverTime) {
    const parsedTime = new Date(serverTime);

    if (Number.isNaN(parsedTime.getTime())) {
        throw new Error('Waktu server tidak valid.');
    }

    const baseServerTime = parsedTime.getTime();
    const basePerformanceTime =
        typeof performance !== 'undefined'
            ? performance.now()
            : Date.now();

    return {
        now() {
            const currentPerformanceTime =
                typeof performance !== 'undefined'
                    ? performance.now()
                    : Date.now();

            return new Date(
                baseServerTime +
                (currentPerformanceTime - basePerformanceTime)
            );
        },

        nowTimestamp() {
            return this.now().getTime();
        }
    };
}

/**
 * Menghitung sisa waktu berdasarkan deadline server.
 */
export function getRemainingSeconds(
    deadline,
    serverClock
) {
    const deadlineTime = new Date(deadline).getTime();

    if (Number.isNaN(deadlineTime)) {
        throw new Error('Batas waktu ujian tidak valid.');
    }

    const currentTime = serverClock
        ? serverClock.nowTimestamp()
        : Date.now();

    return Math.max(
        0,
        Math.ceil((deadlineTime - currentTime) / 1000)
    );
}

/**
 * Memformat sisa waktu.
 */
export function getFormattedRemainingTime(
    deadline,
    serverClock
) {
    return formatCountdown(
        getRemainingSeconds(deadline, serverClock)
    );
}

/**
 * Membuat timer ujian.
 *
 * onTick menerima:
 * {
 *   remainingSeconds,
 *   formattedTime,
 *   isWarning,
 *   isExpired
 * }
 *
 * onWarning dipanggil pada batas peringatan.
 * onExpire dipanggil satu kali ketika waktu habis.
 */
export function createExamTimer({
    deadline,
    serverClock,
    onTick = () => {},
    onWarning = () => {},
    onExpire = () => {},
    warningMinutes = [15, 10, 5, 1],
    interval = 1000
}) {
    if (!deadline) {
        throw new Error('Deadline ujian wajib diisi.');
    }

    const deadlineTime = new Date(deadline).getTime();

    if (Number.isNaN(deadlineTime)) {
        throw new Error('Deadline ujian tidak valid.');
    }

    let timerId = null;
    let expired = false;
    let stopped = false;

    const warningSeconds = warningMinutes
        .map(Number)
        .filter(value => Number.isFinite(value) && value > 0)
        .map(value => Math.floor(value * 60));

    const triggeredWarnings = new Set();

    function tick() {
        if (stopped || expired) return;

        const remainingSeconds = getRemainingSeconds(
            deadline,
            serverClock
        );

        const formattedTime = formatCountdown(
            remainingSeconds
        );

        onTick({
            remainingSeconds,
            formattedTime,
            isWarning: remainingSeconds <= 900,
            isExpired: remainingSeconds <= 0
        });

        for (const warning of warningSeconds) {
            if (
                remainingSeconds <= warning &&
                !triggeredWarnings.has(warning)
            ) {
                triggeredWarnings.add(warning);

                onWarning({
                    remainingSeconds,
                    warningMinutes: warning / 60,
                    formattedTime
                });
            }
        }

        if (remainingSeconds <= 0) {
            expired = true;

            if (timerId !== null) {
                clearInterval(timerId);
                timerId = null;
            }

            onExpire();
        }
    }

    function start() {
        if (stopped || timerId !== null) return;

        tick();

        if (!expired) {
            timerId = setInterval(tick, interval);
        }
    }

    function stop() {
        stopped = true;

        if (timerId !== null) {
            clearInterval(timerId);
            timerId = null;
        }
    }

    function getStatus() {
        const remainingSeconds = getRemainingSeconds(
            deadline,
            serverClock
        );

        return {
            remainingSeconds,
            formattedTime: formatCountdown(remainingSeconds),
            expired: remainingSeconds <= 0,
            running: timerId !== null && !stopped
        };
    }

    return {
        start,
        stop,
        tick,
        getStatus
    };
}

/**
 * Menghitung deadline berdasarkan waktu mulai
 * dan durasi ujian.
 *
 * Gunakan waktu mulai dari server.
 */
export function calculateDeadline(
    startedAt,
    durationMinutes
) {
    const startTime = new Date(startedAt).getTime();
    const duration = Number(durationMinutes);

    if (
        Number.isNaN(startTime) ||
        !Number.isFinite(duration) ||
        duration <= 0
    ) {
        throw new Error('Data waktu ujian tidak valid.');
    }

    return new Date(
        startTime + duration * 60 * 1000
    ).toISOString();
}

/**
 * Memeriksa apakah ujian sudah berakhir.
 */
export function isExamExpired(deadline, serverClock) {
    return getRemainingSeconds(
        deadline,
        serverClock
    ) <= 0;
}

/**
 * Menghasilkan pesan status waktu.
 */
export function getTimerStatus(remainingSeconds) {
    const seconds = Math.max(
        0,
        Number(remainingSeconds) || 0
    );

    if (seconds <= 0) {
        return {
            status: 'expired',
            message: 'Waktu ujian telah habis.',
            level: 'danger'
        };
    }

    if (seconds <= 60) {
        return {
            status: 'critical',
            message: 'Waktu ujian tersisa 1 menit.',
            level: 'danger'
        };
    }

    if (seconds <= 300) {
        return {
            status: 'warning',
            message: 'Waktu ujian tersisa 5 menit.',
            level: 'warning'
        };
    }

    if (seconds <= 900) {
        return {
            status: 'notice',
            message: 'Waktu ujian hampir habis.',
            level: 'info'
        };
    }

    return {
        status: 'normal',
        message: 'Ujian sedang berlangsung.',
        level: 'success'
    };
}
