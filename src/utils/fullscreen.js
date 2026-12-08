
/**
 * Fullscreen Utilities - CBT ASTS
 *
 * Mengatur mode layar penuh dan mendeteksi
 * peserta yang keluar dari fullscreen.
 *
 * Catatan:
 * Browser dapat membatasi fullscreen melalui API.
 * Peserta tetap dapat keluar menggunakan kontrol browser
 * atau sistem operasi.
 */

let fullscreenListener = null;
let fullscreenController = null;

/**
 * Memeriksa apakah browser sedang fullscreen.
 */
export function isFullscreen() {
    return Boolean(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
    );
}

/**
 * Memulai mode fullscreen.
 *
 * Harus dipanggil langsung melalui interaksi peserta,
 * misalnya klik tombol Mulai Ujian.
 */
export async function enterFullscreen(element = document.documentElement) {
    if (!element) {
        throw new Error('Elemen fullscreen tidak ditemukan.');
    }

    if (isFullscreen()) {
        return true;
    }

    try {
        if (element.requestFullscreen) {
            await element.requestFullscreen();
        } else if (element.webkitRequestFullscreen) {
            element.webkitRequestFullscreen();
        } else if (element.msRequestFullscreen) {
            element.msRequestFullscreen();
        } else {
            throw new Error(
                'Browser tidak mendukung mode fullscreen.'
            );
        }

        return isFullscreen();
    } catch (error) {
        throw new Error(
            error.message || 'Gagal mengaktifkan fullscreen.'
        );
    }
}

/**
 * Keluar dari mode fullscreen.
 */
export async function exitFullscreen() {
    if (!isFullscreen()) {
        return true;
    }

    try {
        if (document.exitFullscreen) {
            await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen();
        } else if (document.msExitFullscreen) {
            document.msExitFullscreen();
        }

        return true;
    } catch (error) {
        throw new Error(
            error.message || 'Gagal keluar dari fullscreen.'
        );
    }
}

/**
 * Mengambil elemen fullscreen saat ini.
 */
export function getFullscreenElement() {
    return (
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement ||
        null
    );
}

/**
 * Memantau perubahan fullscreen.
 *
 * onChange menerima:
 * {
 *   fullscreen,
 *   element
 * }
 */
export function onFullscreenChange(onChange) {
    if (typeof onChange !== 'function') {
        throw new Error('Callback harus berupa fungsi.');
    }

    const handler = () => {
        onChange({
            fullscreen: isFullscreen(),
            element: getFullscreenElement()
        });
    };

    const events = [
        'fullscreenchange',
        'webkitfullscreenchange',
        'mozfullscreenchange',
        'MSFullscreenChange'
    ];

    events.forEach(event => {
        document.addEventListener(event, handler);
    });

    return function removeListener() {
        events.forEach(event => {
            document.removeEventListener(event, handler);
        });
    };
}

/**
 * Membuat pengawas fullscreen untuk sesi ujian.
 *
 * Pelanggaran lokal hanya menjadi catatan sementara.
 * Server tetap menjadi sumber pencatatan resmi.
 */
export function createFullscreenMonitor({
    maxViolations = 3,
    onViolation = () => {},
    onChange = () => {},
    onLimitReached = () => {},
    requireFullscreen = true
} = {}) {
    let violationCount = 0;
    let stopped = false;
    let wasFullscreen = false;

    const safeLimit = Math.max(
        0,
        Number(maxViolations) || 0
    );

    function handleChange() {
        if (stopped) return;

        const fullscreen = isFullscreen();

        onChange({
            fullscreen,
            violationCount,
            maxViolations: safeLimit
        });

        if (
            requireFullscreen &&
            wasFullscreen &&
            !fullscreen
        ) {
            violationCount++;

            const violation = {
                type: 'fullscreen_exit',
                violationCount,
                maxViolations: safeLimit,
                occurredAt: new Date().toISOString()
            };

            onViolation(violation);

            if (violationCount >= safeLimit) {
                onLimitReached(violation);
            }
        }

        wasFullscreen = fullscreen;
    }

    const removeListener = onFullscreenChange(handleChange);

    function start() {
        if (stopped) {
            throw new Error(
                'Monitor fullscreen sudah dihentikan.'
            );
        }

        wasFullscreen = isFullscreen();

        if (requireFullscreen && !wasFullscreen) {
            onChange({
                fullscreen: false,
                violationCount,
                maxViolations: safeLimit
            });
        }
    }

    function getStatus() {
        return {
            fullscreen: isFullscreen(),
            violationCount,
            maxViolations: safeLimit,
            remainingViolations: Math.max(
                0,
                safeLimit - violationCount
            ),
            limitReached:
                safeLimit === 0 ||
                violationCount >= safeLimit
        };
    }

    function stop() {
        if (stopped) return;

        stopped = true;
        removeListener();
    }

    return {
        start,
        stop,
        getStatus
    };
}

/**
 * Membuat tombol fullscreen sederhana.
 */
export function toggleFullscreen() {
    if (isFullscreen()) {
        return exitFullscreen();
    }

    return enterFullscreen();
}

/**
 * Memeriksa dukungan fullscreen browser.
 */
export function isFullscreenSupported() {
    return Boolean(
        document.documentElement.requestFullscreen ||
        document.documentElement.webkitRequestFullscreen ||
        document.documentElement.msRequestFullscreen
    );
}

/**
 * Mengambil informasi dukungan fullscreen.
 */
export function getFullscreenSupport() {
    return {
        supported: isFullscreenSupported(),
        active: isFullscreen(),
        element: getFullscreenElement()
            ? getFullscreenElement().tagName
            : null
    };
}
