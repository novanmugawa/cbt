
import { supabase, isSupabaseConfigured } from './supabase.js';
import { APP_CONFIG } from '../config/app-config.js';

/**
 * SYSTEM SERVICE
 * Pemeriksaan koneksi dan kesiapan sistem CBT ASTS.
 */

export function getSystemInformation() {
    return {
        name: APP_CONFIG.name,
        version: APP_CONFIG.version,
        school: APP_CONFIG.school,
        academicYear: APP_CONFIG.academicYear,
        semester: APP_CONFIG.semester,
        environment: APP_CONFIG.environment,
        timezone: 'Asia/Jakarta',
        checkedAt: new Date().toISOString()
    };
}

/**
 * Memeriksa konfigurasi Supabase.
 */
export function checkSupabaseConfiguration() {
    return {
        configured: Boolean(isSupabaseConfigured),
        available: Boolean(supabase),
        message: isSupabaseConfigured
            ? 'Konfigurasi Supabase tersedia.'
            : 'Supabase belum dikonfigurasi.'
    };
}

/**
 * Memeriksa koneksi ke Supabase.
 * Menggunakan tabel profiles untuk pengujian akses.
 * Hasil dapat dipengaruhi oleh kebijakan RLS.
 */
export async function checkDatabaseConnection() {
    if (!supabase || !isSupabaseConfigured) {
        return {
            connected: false,
            message: 'Supabase belum dikonfigurasi.'
        };
    }

    try {
        const { error } = await supabase
            .from('profiles')
            .select('id', { head: true, count: 'exact' })
            .limit(1);

        if (error) {
            return {
                connected: false,
                message: error.message,
                code: error.code || null
            };
        }

        return {
            connected: true,
            message: 'Database Supabase dapat diakses.'
        };
    } catch (error) {
        return {
            connected: false,
            message: error.message || 'Koneksi database gagal.'
        };
    }
}

/**
 * Memeriksa sesi autentikasi.
 */
export async function checkAuthentication() {
    if (!supabase) {
        return {
            authenticated: false,
            user: null
        };
    }

    try {
        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        const session = data?.session || null;

        return {
            authenticated: Boolean(session),
            user: session?.user || null,
            expiresAt: session?.expires_at || null
        };
    } catch (error) {
        return {
            authenticated: false,
            user: null,
            message: error.message
        };
    }
}

/**
 * Memeriksa ketersediaan IndexedDB.
 */
export function checkLocalStorageSupport() {
    const indexedDBAvailable = typeof indexedDB !== 'undefined';

    return {
        indexedDB: indexedDBAvailable,
        localStorage: typeof localStorage !== 'undefined',
        sessionStorage: typeof sessionStorage !== 'undefined',
        supported: indexedDBAvailable
    };
}

/**
 * Memeriksa apakah browser mendukung fullscreen.
 */
export function checkFullscreenSupport() {
    return {
        supported: Boolean(
            document.documentElement?.requestFullscreen
        ),
        currentlyFullscreen: Boolean(document.fullscreenElement)
    };
}

/**
 * Memeriksa dukungan browser dasar.
 */
export function getBrowserInformation() {
    return {
        userAgent: navigator.userAgent || 'Unknown',
        language: navigator.language || 'id-ID',
        online: navigator.onLine,
        platform: navigator.platform || 'Unknown',
        screenWidth: window.screen?.width || 0,
        screenHeight: window.screen?.height || 0,
        viewportWidth: window.innerWidth || 0,
        viewportHeight: window.innerHeight || 0,
        isMobile: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    };
}

/**
 * Memeriksa kesiapan sistem secara keseluruhan.
 */
export async function runSystemDiagnostics() {
    const configuration = checkSupabaseConfiguration();
    const database = await checkDatabaseConnection();
    const authentication = await checkAuthentication();
    const browser = getBrowserInformation();
    const localStorageSupport = checkLocalStorageSupport();
    const fullscreen = checkFullscreenSupport();

    const checks = [
        {
            name: 'Konfigurasi Supabase',
            passed: configuration.configured
        },
        {
            name: 'Koneksi database',
            passed: database.connected
        },
        {
            name: 'IndexedDB',
            passed: localStorageSupport.indexedDB
        },
        {
            name: 'Browser online',
            passed: browser.online
        }
    ];

    return {
        system: getSystemInformation(),
        configuration,
        database,
        authentication,
        browser,
        localStorage: localStorageSupport,
        fullscreen,
        checks,
        ready: checks.every(item => item.passed),
        checkedAt: new Date().toISOString()
    };
}

/**
 * Mengambil status koneksi browser.
 */
export function getNetworkStatus() {
    return {
        online: navigator.onLine,
        connectionType: navigator.connection?.effectiveType || 'unknown',
        downlink: navigator.connection?.downlink || null,
        rtt: navigator.connection?.rtt || null,
        saveData: navigator.connection?.saveData || false
    };
}

/**
 * Memantau perubahan koneksi internet.
 *
 * Contoh:
 * const stop = monitorNetworkStatus(status => {
 *     console.log(status);
 * });
 *
 * stop();
 */
export function monitorNetworkStatus(callback) {
    if (typeof callback !== 'function') {
        throw new Error('Callback harus berupa fungsi.');
    }

    const handleOnline = () => {
        callback({
            online: true,
            message: 'Koneksi internet tersambung.'
        });
    };

    const handleOffline = () => {
        callback({
            online: false,
            message: 'Koneksi internet terputus.'
        });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
    };
}

/**
 * Mengambil status kesehatan sistem dari backend.
 *
 * Edge Function system-health harus dibuat dan di-deploy
 * sebelum fungsi ini dapat digunakan.
 */
export async function getBackendHealth() {
    if (!supabase) {
        return {
            healthy: false,
            message: 'Supabase belum dikonfigurasi.'
        };
    }

    try {
        const { data, error } = await supabase.functions.invoke(
            'system-health',
            { body: {} }
        );

        if (error) throw error;

        if (!data || data.success === false) {
            throw new Error(data?.message || 'Backend tidak sehat.');
        }

        return {
            healthy: true,
            status: data.status || 'healthy',
            services: data.services || {},
            checkedAt: data.checkedAt || new Date().toISOString()
        };
    } catch (error) {
        return {
            healthy: false,
            message: error.message || 'Pemeriksaan backend gagal.'
        };
    }
}

/**
 * Mengambil seluruh informasi diagnostik.
 */
export async function getCompleteSystemStatus() {
    const [diagnostics, backend] = await Promise.all([
        runSystemDiagnostics(),
        getBackendHealth()
    ]);

    return {
        ...diagnostics,
        backend,
        overallReady: diagnostics.ready && backend.healthy
    };
}
