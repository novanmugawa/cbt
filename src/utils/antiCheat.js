
/**
 * Anti Cheat Utilities - CBT ASTS
 *
 * Memantau aktivitas browser selama ujian:
 * - Perpindahan tab
 * - Halaman menjadi tersembunyi
 * - Browser kehilangan fokus
 * - Peserta kembali ke halaman ujian
 *
 * Catatan:
 * Penghitungan di browser hanya bersifat sementara.
 * Backend Supabase menjadi sumber data pelanggaran resmi.
 */

const DEFAULT_OPTIONS = {
    maxViolations: 3,
    debounceMs: 1500,
    onViolation: () => {},
    onActivity: () => {},
    onLimitReached: () => {}
};

/**
 * Membuat pengawas aktivitas peserta.
 */
export function createAntiCheatMonitor(options = {}) {
    const config = {
        ...DEFAULT_OPTIONS,
        ...options
    };

    let violationCount = 0;
    let started = false;
    let stopped = false;
    let limitNotified = false;

    let lastViolationTime = 0;
    let wasHidden = document.hidden;
    let wasFocused = document.hasFocus();

    const violations = [];

    /**
     * Mencatat aktivitas biasa.
     */
    function reportActivity(type, details = {}) {
        config.onActivity({
            type,
            occurredAt: new Date().toISOString(),
            details
        });
    }

    /**
     * Mencatat satu kejadian pelanggaran.
     *
     * Debounce digunakan agar blur dan visibilitychange
     * yang terjadi hampir bersamaan tidak dihitung ganda.
     */
    function recordViolation(type, details = {}) {
        if (!started || stopped) return null;

        const now = Date.now();

        if (
            now - lastViolationTime <
            config.debounceMs
        ) {
            return null;
        }

        lastViolationTime = now;
        violationCount++;

        const violation = {
            id: createViolationId(),
            type,
            violationCount,
            maxViolations: config.maxViolations,
            occurredAt: new Date().toISOString(),
            details
        };

        violations.push(violation);

        // Callback untuk antrean pelanggaran lokal.
        config.onViolation(violation);

        reportActivity('violation_recorded', {
            violationType: type,
            violationCount
        });

        if (
            violationCount >= config.maxViolations &&
            !limitNotified
        ) {
            limitNotified = true;

            config.onLimitReached({
                violationCount,
                maxViolations: config.maxViolations,
                violation
            });
        }

        return violation;
    }

    /**
     * Membuat ID kejadian.
     */
    function createViolationId() {
        if (crypto.randomUUID) {
            return crypto.randomUUID();
        }

        return [
            Date.now(),
            Math.random().toString(36).slice(2, 10)
        ].join('-');
    }

    /**
     * Mendeteksi peserta berpindah tab
     * atau halaman menjadi tersembunyi.
     */
    function handleVisibilityChange() {
        if (stopped) return;

        const hidden = document.hidden;

        if (hidden && !wasHidden) {
            recordViolation('tab_hidden', {
                visibilityState: document.visibilityState
            });
        }

        if (!hidden && wasHidden) {
            reportActivity('tab_visible');
        }

        wasHidden = hidden;
    }

    /**
     * Mendeteksi browser kehilangan fokus.
     */
    function handleBlur() {
        if (stopped) return;

        if (wasFocused) {
            recordViolation('window_blur', {
                message: 'Jendela browser kehilangan fokus.'
            });
        }

        wasFocused = false;
    }

    /**
     * Mendeteksi browser kembali mendapatkan fokus.
     */
    function handleFocus() {
        if (stopped) return;

        if (!wasFocused) {
            reportActivity('window_focus');
        }

        wasFocused = true;
    }

    /**
     * Mendeteksi halaman akan ditinggalkan.
     *
     * Tidak langsung dihitung sebagai pelanggaran baru,
     * karena event ini dapat terjadi saat refresh atau
     * navigasi normal.
     */
    function handlePageHide() {
        if (stopped) return;

        reportActivity('page_hide', {
            message: 'Halaman ujian memasuki pagehide.'
        });
    }

    /**
     * Memulai pemantauan.
     */
    function start() {
        if (started && !stopped) {
            return;
        }

        if (stopped) {
            throw new Error(
                'Monitor sudah dihentikan dan tidak dapat digunakan kembali.'
            );
        }

        started = true;

        wasHidden = document.hidden;
        wasFocused = document.hasFocus();

        document.addEventListener(
            'visibilitychange',
            handleVisibilityChange
        );

        window.addEventListener(
            'blur',
            handleBlur
        );

        window.addEventListener(
            'focus',
            handleFocus
        );

        window.addEventListener(
            'pagehide',
            handlePageHide
        );

        reportActivity('monitor_started');
    }

    /**
     * Mengambil seluruh pelanggaran sementara.
     */
    function getViolations() {
        return [...violations];
    }

    /**
     * Mengambil status monitoring.
     */
    function getStatus() {
        return {
            active: started && !stopped,
            violationCount,
            maxViolations: config.maxViolations,
            remainingViolations: Math.max(
                0,
                config.maxViolations - violationCount
            ),
            limitReached:
                violationCount >= config.maxViolations,
            pageHidden: document.hidden,
            windowFocused: document.hasFocus()
        };
    }

    /**
     * Menghapus antrean pelanggaran lokal
     * yang sudah berhasil diproses server.
     */
    function clearViolations(ids = []) {
        if (!Array.isArray(ids) || ids.length === 0) {
            return;
        }

        const idSet = new Set(ids);

        for (let i = violations.length - 1; i >= 0; i--) {
            if (idSet.has(violations[i].id)) {
                violations.splice(i, 1);
            }
        }
    }

    /**
     * Menghentikan seluruh listener.
     */
    function stop() {
        if (stopped) return;

        stopped = true;
        started = false;

        document.removeEventListener(
            'visibilitychange',
            handleVisibilityChange
        );

        window.removeEventListener(
            'blur',
            handleBlur
        );

        window.removeEventListener(
            'focus',
            handleFocus
        );

        window.removeEventListener(
            'pagehide',
            handlePageHide
        );
    }

    return {
        start,
        stop,
        getStatus,
        getViolations,
        clearViolations
    };
}

/**
 * Mengambil informasi kondisi browser.
 */
export function getBrowserActivity() {
    return {
        online: navigator.onLine,
        pageHidden: document.hidden,
        visibilityState: document.visibilityState,
        windowFocused: document.hasFocus(),
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        language: navigator.language,
        timestamp: new Date().toISOString()
    };
}

/**
 * Memeriksa apakah browser sedang online.
 */
export function isBrowserOnline() {
    return navigator.onLine;
}

/**
 * Memantau perubahan koneksi internet.
 */
export function onConnectionChange(callback) {
    if (typeof callback !== 'function') {
        throw new Error('Callback harus berupa fungsi.');
    }

    const handleOnline = () => {
        callback({
            online: true,
            timestamp: new Date().toISOString()
        });
    };

    const handleOffline = () => {
        callback({
            online: false,
            timestamp: new Date().toISOString()
        });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return function removeListener() {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
    };
}
