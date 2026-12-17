
/*
==================================================
 CBT ASTS
 SMK MUHAMMADIYAH 3 WATES
 SUPABASE CLIENT CONFIGURATION
 Tahun Pelajaran 2026/2027
==================================================
 File: src/services/supabase.js
 Fungsi: Koneksi frontend ke Supabase
==================================================
*/

import { createClient } from '@supabase/supabase-js';

// Mengambil konfigurasi dari environment variables
// URL proyek harus berupa root project, bukan endpoint REST (/rest/v1).
// Normalisasi ini mencegah URL Edge Function menjadi /rest/v1/functions/v1/...
const SUPABASE_URL_RAW = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_URL = typeof SUPABASE_URL_RAW === 'string'
    ? SUPABASE_URL_RAW.trim()
        .replace(/\\/rest\\/v1\\/?$/i, '')
        .replace(/\\/+$/, '')
    : '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Memeriksa konfigurasi Supabase
export const isSupabaseConfigured = Boolean(
    SUPABASE_URL && SUPABASE_ANON_KEY
);

// Membuat client Supabase
export const supabase = isSupabaseConfigured
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true,
            storage: window.localStorage
        },

        global: {
            headers: {
                'X-Client-Info': 'cbt-asts-web/1.0.0'
            }
        }
    })
    : null;

/**
 * Memastikan koneksi Supabase sudah dikonfigurasi.
 * Digunakan sebelum menjalankan layanan database.
 */
export function getSupabase() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error(
            'Konfigurasi Supabase belum tersedia. ' +
            'Periksa VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.'
        );
    }

    return supabase;
}

/**
 * Memeriksa status koneksi konfigurasi.
 */
export function checkSupabaseConfiguration() {
    return {
        configured: isSupabaseConfigured,
        urlAvailable: Boolean(SUPABASE_URL),
        publicKeyAvailable: Boolean(SUPABASE_ANON_KEY)
    };
}

/**
 * Mengambil sesi pengguna yang sedang aktif.
 */
export async function getCurrentSession() {
    const client = getSupabase();

    const { data, error } = await client.auth.getSession();

    if (error) {
        throw error;
    }

    return data.session;
}

/**
 * Mengambil data pengguna yang sedang login.
 */
export async function getCurrentUser() {
    const client = getSupabase();

    const { data, error } = await client.auth.getUser();

    if (error) {
        throw error;
    }

    return data.user;
}

/**
 * Memantau perubahan status autentikasi.
 */
export function onAuthStateChange(callback) {
    const client = getSupabase();

    return client.auth.onAuthStateChange(
        (event, session) => {
            callback(event, session);
        }
    );
}

/**
 * Logout pengguna.
 */
export async function signOutUser() {
    const client = getSupabase();

    const { error } = await client.auth.signOut();

    if (error) {
        throw error;
    }

    return true;
}

// Informasi konfigurasi saat aplikasi dimuat
if (isSupabaseConfigured) {
    console.info('Supabase client berhasil dikonfigurasi.');
} else {
    console.warn(
        'Supabase belum dikonfigurasi. ' +
        'Aplikasi berjalan dalam mode pengembangan.'
    );
}
