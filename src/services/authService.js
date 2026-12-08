
import { getSupabase } from './supabase.js';

/**
 * Layanan autentikasi CBT ASTS
 *
 * Login peserta:
 * - Menggunakan username/NIS dan password.
 *
 * Login petugas:
 * - Menggunakan email dan password.
 *
 * Autentikasi dilakukan melalui Supabase Edge Function
 * agar proses verifikasi kredensial ditangani backend.
 */

const AUTH_FUNCTION = 'auth-login';

/**
 * Memvalidasi data login.
 */
function validateLogin(identifier, password, userType) {
    if (!identifier || !identifier.trim()) {
        throw new Error('Username atau email wajib diisi.');
    }

    if (!password) {
        throw new Error('Password wajib diisi.');
    }

    if (!['student', 'staff'].includes(userType)) {
        throw new Error('Jenis akun tidak valid.');
    }
}

/**
 * Login peserta atau petugas.
 *
 * Kontrak respons Edge Function yang digunakan:
 * {
 *   session: {
 *     access_token: "...",
 *     refresh_token: "..."
 *   },
 *   profile: { ... }
 * }
 */
export async function login({
    identifier,
    password,
    userType = 'student'
}) {
    validateLogin(identifier, password, userType);

    const client = getSupabase();

    const { data, error } = await client.functions.invoke(
        AUTH_FUNCTION,
        {
            body: {
                identifier: identifier.trim(),
                password,
                userType
            }
        }
    );

    if (error) {
        throw new Error(
            error.message || 'Login gagal. Periksa kembali akun Anda.'
        );
    }

    if (
        !data?.session?.access_token ||
        !data?.session?.refresh_token
    ) {
        throw new Error(
            data?.message || 'Respons autentikasi dari server tidak valid.'
        );
    }

    // Menyimpan sesi autentikasi ke Supabase client.
    const { data: sessionData, error: sessionError } =
        await client.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token
        });

    if (sessionError) {
        throw new Error(
            sessionError.message || 'Gagal menyimpan sesi login.'
        );
    }

    return {
        user: sessionData.user,
        session: sessionData.session,
        profile: data.profile || null
    };
}

/**
 * Login peserta.
 * identifier biasanya berisi NIS atau username.
 */
export async function loginStudent(username, password) {
    return login({
        identifier: username,
        password,
        userType: 'student'
    });
}

/**
 * Login petugas.
 * identifier berisi email petugas.
 */
export async function loginStaff(email, password) {
    return login({
        identifier: email,
        password,
        userType: 'staff'
    });
}

/**
 * Logout pengguna.
 */
export async function logout() {
    const client = getSupabase();

    const { error } = await client.auth.signOut();

    if (error) {
        throw new Error(error.message || 'Gagal logout.');
    }

    return true;
}

/**
 * Mengambil sesi login saat ini.
 */
export async function getSession() {
    const client = getSupabase();

    const { data, error } = await client.auth.getSession();

    if (error) {
        throw error;
    }

    return data.session;
}

/**
 * Mengambil pengguna yang sedang login.
 */
export async function getUser() {
    const client = getSupabase();

    const { data, error } = await client.auth.getUser();

    if (error) {
        throw error;
    }

    return data.user;
}

/**
 * Memeriksa apakah pengguna sudah login.
 */
export async function isLoggedIn() {
    const session = await getSession();

    return Boolean(session);
}

/**
 * Mengambil profil pengguna dari tabel profiles.
 */
export async function getMyProfile() {
    const client = getSupabase();
    const user = await getUser();

    if (!user) {
        throw new Error('Pengguna belum login.');
    }

    const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil profil pengguna.'
        );
    }

    return data;
}

/**
 * Memantau perubahan status autentikasi.
 */
export function onAuthChange(callback) {
    const client = getSupabase();

    return client.auth.onAuthStateChange(
        (event, session) => {
            callback(event, session);
        }
    );
}
