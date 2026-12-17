import { getSupabase } from './supabase.js';

/**
 * Layanan autentikasi CBT ASTS.
 * Endpoint auth-login mengembalikan standar:
 * { success: true, message, data: { accessToken, refreshToken, user, student } }
 */

const AUTH_FUNCTION = 'auth-login';
const STAFF_ROLES = ['admin', 'teacher', 'proctor'];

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

/** Ambil pesan error server jika Edge Function mengembalikan HTTP non-2xx. */
async function getFunctionErrorMessage(error) {
    const context = error?.context;
    if (context && typeof context.clone === 'function') {
        try {
            const body = await context.clone().json();
            if (body?.message) return body.message;
            if (body?.error_description) return body.error_description;
            if (body?.error) return typeof body.error === 'string' ? body.error : body.error.message;
        } catch {
            // Respons bukan JSON; gunakan pesan standar di bawah.
        }
    }
    return error?.message || 'Login gagal. Periksa kembali akun Anda.';
}

/** Mendukung respons API langsung maupun terbungkus lebih dari satu lapis. */
function unwrapPayload(response) {
    let payload = response;
    for (let i = 0; i < 3; i += 1) {
        if (!payload || typeof payload !== 'object' || !payload.data || typeof payload.data !== 'object') {
            break;
        }
        payload = payload.data;
    }
    return payload || {};
}

function normalizeProfile(apiUser, studentData) {
    if (!apiUser || typeof apiUser !== 'object') {
        throw new Error('Server tidak mengirim data pengguna.');
    }

    const role = String(apiUser.role || apiUser.app_role || '').toLowerCase();
    const id = apiUser.id || apiUser.user_id || apiUser.profile_id;

    if (!id || !role) {
        throw new Error('Profil pengguna dari server tidak lengkap (ID atau peran tidak ditemukan).');
    }

    const student = studentData && typeof studentData === 'object' ? studentData : null;

    return {
        id,
        username: apiUser.username || '',
        full_name: apiUser.fullName || apiUser.full_name || apiUser.name || '',
        role,
        is_active: apiUser.is_active !== false && apiUser.isActive !== false,
        ...(student ? {
            student_id: student.id || null,
            student_number: student.student_number || '',
            class_id: student.class_id || null,
            room_id: student.room_id || null,
            classes: student.classes || null
        } : {})
    };
}

/** Login peserta atau petugas melalui Supabase Edge Function. */
export async function login({ identifier, password, userType = 'student' }) {
    validateLogin(identifier, password, userType);

    const client = getSupabase();
    const { data: response, error } = await client.functions.invoke(AUTH_FUNCTION, {
        body: {
            identifier: identifier.trim(),
            password,
            userType
        }
    });

    if (error) {
        throw new Error(await getFunctionErrorMessage(error));
    }

    if (!response || response.success === false) {
        throw new Error(response?.message || 'Login gagal. Periksa kembali akun Anda.');
    }

    const payload = unwrapPayload(response);
    const accessToken = payload.accessToken || payload.access_token;
    const refreshToken = payload.refreshToken || payload.refresh_token;
    const apiUser = payload.user || payload.profile;
    const profile = normalizeProfile(apiUser, payload.student);

    if (!accessToken || !refreshToken) {
        throw new Error('Token autentikasi dari server tidak lengkap. Periksa respons Edge Function auth-login.');
    }

    if (userType === 'student' && profile.role !== 'student') {
        throw new Error('Akun ini bukan akun peserta asesmen.');
    }
    if (userType === 'staff' && !STAFF_ROLES.includes(profile.role)) {
        throw new Error('Akun ini tidak memiliki hak akses petugas.');
    }
    if (profile.is_active === false) {
        throw new Error('Akun tidak aktif. Silakan hubungi administrator.');
    }

    const { data: sessionData, error: sessionError } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
    });

    if (sessionError) {
        throw new Error(sessionError.message || 'Gagal menyimpan sesi login.');
    }
    if (!sessionData?.session || !sessionData?.user) {
        throw new Error('Supabase belum berhasil menyimpan sesi login.');
    }

    return {
        user: sessionData.user,
        session: sessionData.session,
        profile,
        student: payload.student || null,
        message: payload.message || response.message || 'Login berhasil.'
    };
}

export async function loginStudent(username, password) {
    return login({ identifier: username, password, userType: 'student' });
}

export async function loginStaff(email, password) {
    return login({ identifier: email, password, userType: 'staff' });
}

export async function logout() {
    const client = getSupabase();
    const { error } = await client.auth.signOut();
    if (error) throw new Error(error.message || 'Gagal logout.');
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

    if (!user) throw new Error('Pengguna belum login.');

    const { data, error } = await client
        .from('profiles')
        .select('id, username, full_name, role, is_active')
        .eq('id', user.id)
        .single();

    if (error) throw new Error(error.message || 'Gagal mengambil profil pengguna.');
    return data;
}

export function onAuthChange(callback) {
    const client = getSupabase();
    return client.auth.onAuthStateChange((event, session) => callback(event, session));
}
