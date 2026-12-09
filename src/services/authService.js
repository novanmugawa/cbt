import { getSupabase } from './supabase.js';

/**
 * Layanan autentikasi CBT ASTS.
 *
 * Kontrak auth-login:
 * { success: true, data: { accessToken, refreshToken, user, student } }
 *
 * Jawaban Edge Function dibungkus oleh successResponse(),
 * sehingga token dan profil berada di dalam properti data.
 */

const AUTH_FUNCTION = 'auth-login';

function validateLogin(identifier, password, userType) {
    if (typeof identifier !== 'string' || !identifier.trim()) {
        throw new Error('Username atau email wajib diisi.');
    }

    if (typeof password !== 'string' || !password) {
        throw new Error('Password wajib diisi.');
    }

    if (!['student', 'staff'].includes(userType)) {
        throw new Error('Jenis akun tidak valid.');
    }
}

/**
 * Mengubah bentuk profil dari API menjadi bentuk konsisten
 * yang dipakai halaman frontend.
 */
function normalizeProfile(apiUser, studentData) {
    if (!apiUser?.id || !apiUser?.role) {
        throw new Error('Server tidak mengirim profil pengguna yang valid.');
    }

    const student = studentData && typeof studentData === 'object'
        ? studentData
        : null;

    return {
        id: apiUser.id,
        username: apiUser.username || '',
        full_name: apiUser.fullName || apiUser.full_name || '',
        role: apiUser.role,
        is_active: true,
        ...(student ? {
            student_id: student.id,
            student_number: student.student_number || '',
            class_id: student.class_id || null,
            room_id: student.room_id || null,
            classes: student.classes || null
        } : {})
    };
}

/**
 * Login peserta atau petugas melalui Edge Function.
 */
export async function login({
    identifier,
    password,
    userType = 'student'
}) {
    validateLogin(identifier, password, userType);

    const client = getSupabase();

    const { data: response, error } = await client.functions.invoke(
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

    if (response?.success === false) {
        throw new Error(
            response.message || 'Login gagal. Periksa kembali akun Anda.'
        );
    }

    // successResponse() membungkus payload di response.data.
    const payload = response?.data ?? response;
    const accessToken = payload?.accessToken ?? payload?.access_token;
    const refreshToken = payload?.refreshToken ?? payload?.refresh_token;

    if (!accessToken || !refreshToken) {
        throw new Error(
            response?.message || 'Token autentikasi dari server tidak lengkap.'
        );
    }

    const profile = normalizeProfile(payload.user, payload.student);

    if (userType === 'student' && profile.role !== 'student') {
        throw new Error('Akun ini bukan akun peserta asesmen.');
    }

    if (userType === 'staff' && !['admin', 'teacher', 'proctor'].includes(profile.role)) {
        throw new Error('Akun ini tidak memiliki hak akses petugas.');
    }

    const { data: sessionData, error: sessionError } =
        await client.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken
        });

    if (sessionError) {
        throw new Error(
            sessionError.message || 'Gagal menyimpan sesi login.'
        );
    }

    if (!sessionData?.session || !sessionData?.user) {
        throw new Error('Sesi login tidak berhasil disimpan.');
    }

    return {
        user: sessionData.user,
        session: sessionData.session,
        profile,
        student: payload.student || null,
        message: payload.message || response?.message || 'Login berhasil.'
    };
}

export async function loginStudent(username, password) {
    return login({
        identifier: username,
        password,
        userType: 'student'
    });
}

export async function loginStaff(email, password) {
    return login({
        identifier: email,
        password,
        userType: 'staff'
    });
}

export async function logout() {
    const client = getSupabase();
    const { error } = await client.auth.signOut();

    if (error) {
        throw new Error(error.message || 'Gagal logout.');
    }

    return true;
}

export async function getSession() {
    const client = getSupabase();
    const { data, error } = await client.auth.getSession();

    if (error) throw error;
    return data.session;
}

export async function getUser() {
    const client = getSupabase();
    const { data, error } = await client.auth.getUser();

    if (error) throw error;
    return data.user;
}

export async function isLoggedIn() {
    return Boolean(await getSession());
}

export async function getMyProfile() {
    const client = getSupabase();
    const user = await getUser();

    if (!user) {
        throw new Error('Pengguna belum login.');
    }

    const { data, error } = await client
        .from('profiles')
        .select('id, username, full_name, role, is_active')
        .eq('id', user.id)
        .single();

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil profil pengguna.'
        );
    }

    return data;
}

export function onAuthChange(callback) {
    const client = getSupabase();

    return client.auth.onAuthStateChange((event, session) => {
        callback(event, session);
    });
}
