
/**
 * CBT ASTS - Authentication Login
 * SMK Muhammadiyah 3 Wates
 *
 * Login peserta menggunakan NIS + password.
 * Login petugas menggunakan email + password.
 *
 * SUPABASE_SERVICE_ROLE_KEY hanya digunakan di server.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import {
    handleCors,
    getCorsHeaders
} from '../_shared/cors.ts';

import {
    errorResponse,
    successResponse,
    handleApiError
} from '../_shared/response.ts';

import {
    isNonEmptyString
} from '../_shared/validation.ts';

interface LoginRequest {
    identifier: string;
    password: string;
    userType: 'student' | 'staff';
}

const ALLOWED_ROLES = [
    'admin',
    'teacher',
    'proctor',
    'student'
];

/**
 * Membuat Supabase client server.
 * Client ini hanya boleh digunakan di Edge Function.
 */
function createServerClients() {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const anonKey =
        Deno.env.get('SUPABASE_ANON_KEY') ||
        Deno.env.get('SUPABASE_PUBLISHABLE_KEY');

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
        throw new Error('Konfigurasi Supabase server belum lengkap.');
    }

    const adminClient = createClient(
        supabaseUrl,
        serviceRoleKey,
        {
            auth: {
                persistSession: false,
                autoRefreshToken: false
            }
        }
    );

    const authClient = createClient(
        supabaseUrl,
        anonKey,
        {
            auth: {
                persistSession: false,
                autoRefreshToken: false
            }
        }
    );

    return {
        adminClient,
        authClient
    };
}

/**
 * Memeriksa format input login.
 */
function validateLoginInput(
    body: LoginRequest
): string | null {
    if (!body || typeof body !== 'object') {
        return 'Data login tidak valid.';
    }

    if (!isNonEmptyString(body.identifier, 1, 254)) {
        return 'NIS atau email wajib diisi.';
    }

    if (!isNonEmptyString(body.password, 1, 128)) {
        return 'Password wajib diisi.';
    }

    if (!['student', 'staff'].includes(body.userType)) {
        return 'Jenis login tidak valid.';
    }

    return null;
}

/**
 * Mengambil profil peserta berdasarkan NIS.
 *
 * Asumsi database:
 * students.nis
 * students.profile_id
 * students.is_active
 *
 * profiles.id
 * profiles.email
 * profiles.full_name
 * profiles.role
 * profiles.is_active
 */
async function findStudentProfile(
    adminClient: ReturnType<typeof createClient>,
    nis: string
) {
    const { data: student, error: studentError } =
        await adminClient
            .from('students')
            .select('id, profile_id, nis, is_active')
            .eq('nis', nis)
            .maybeSingle();

    if (studentError) {
        console.error('Student lookup failed:', studentError.message);
        throw new Error('Gagal memeriksa data peserta.');
    }

    if (!student || !student.profile_id || student.is_active === false) {
        return null;
    }

    const { data: profile, error: profileError } =
        await adminClient
            .from('profiles')
            .select('id, email, full_name, role, is_active')
            .eq('id', student.profile_id)
            .maybeSingle();

    if (profileError) {
        console.error('Student profile lookup failed:', profileError.message);
        throw new Error('Gagal memeriksa profil peserta.');
    }

    if (
        !profile ||
        profile.role !== 'student' ||
        profile.is_active === false ||
        !profile.email
    ) {
        return null;
    }

    return {
        profile,
        student
    };
}

/**
 * Mengambil profil petugas berdasarkan email.
 */
async function findStaffProfile(
    adminClient: ReturnType<typeof createClient>,
    email: string
) {
    const normalizedEmail = email.trim().toLowerCase();

    const { data: profile, error } = await adminClient
        .from('profiles')
        .select('id, email, full_name, role, is_active')
        .ilike('email', normalizedEmail)
        .maybeSingle();

    if (error) {
        console.error('Staff profile lookup failed:', error.message);
        throw new Error('Gagal memeriksa akun petugas.');
    }

    if (
        !profile ||
        !['admin', 'teacher', 'proctor'].includes(profile.role) ||
        profile.is_active === false
    ) {
        return null;
    }

    return profile;
}

/**
 * Handler utama login.
 */
Deno.serve(async (req: Request) => {
    const origin = req.headers.get('origin');
    const corsHeaders = getCorsHeaders(origin);

    // Menangani preflight browser.
    const preflight = handleCors(req);

    if (preflight) {
        return preflight;
    }

    // Hanya menerima POST.
    if (req.method !== 'POST') {
        return new Response(
            JSON.stringify({
                success: false,
                message: 'Metode HTTP tidak diizinkan.'
            }),
            {
                status: 405,
                headers: {
                    ...corsHeaders,
                    'Content-Type': 'application/json',
                    'Allow': 'POST, OPTIONS'
                }
            }
        );
    }

    try {
        // Membaca request.
        let body: LoginRequest;

        try {
            body = await req.json();
        } catch {
            return new Response(
                JSON.stringify({
                    success: false,
                    message: 'Format JSON tidak valid.'
                }),
                {
                    status: 400,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }

        // Validasi input.
        const validationError = validateLoginInput(body);

        if (validationError) {
            return new Response(
                JSON.stringify({
                    success: false,
                    message: validationError
                }),
                {
                    status: 422,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }

        const { adminClient, authClient } = createServerClients();

        let profile: {
            id: string;
            email: string;
            full_name: string;
            role: string;
            is_active: boolean;
        } | null = null;

        let studentId: string | null = null;

        // Identifikasi akun berdasarkan jenis login.
        if (body.userType === 'student') {
            const nis = body.identifier.trim();

            const result = await findStudentProfile(
                adminClient,
                nis
            );

            if (!result) {
                return new Response(
                    JSON.stringify({
                        success: false,
                        message: 'NIS atau password tidak sesuai.'
                    }),
                    {
                        status: 401,
                        headers: {
                            ...corsHeaders,
                            'Content-Type': 'application/json'
                        }
                    }
                );
            }

            profile = result.profile;
            studentId = result.student.id;

        } else {
            profile = await findStaffProfile(
                adminClient,
                body.identifier
            );

            if (!profile) {
                return new Response(
                    JSON.stringify({
                        success: false,
                        message: 'Email atau password tidak sesuai.'
                    }),
                    {
                        status: 401,
                        headers: {
                            ...corsHeaders,
                            'Content-Type': 'application/json'
                        }
                    }
                );
            }
        }

        // Pastikan role yang ditemukan valid.
        if (!profile || !ALLOWED_ROLES.includes(profile.role)) {
            return new Response(
                JSON.stringify({
                    success: false,
                    message: 'Akun tidak memiliki hak akses.'
                }),
                {
                    status: 403,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }

        // Autentikasi password melalui Supabase Auth.
        const { data: authData, error: authError } =
            await authClient.auth.signInWithPassword({
                email: profile.email,
                password: body.password
            });

        if (authError || !authData.user || !authData.session) {
            return new Response(
                JSON.stringify({
                    success: false,
                    message: 'NIS/email atau password tidak sesuai.'
                }),
                {
                    status: 401,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }

        // Pastikan identitas Supabase Auth sama dengan profil database.
        if (authData.user.id !== profile.id) {
            await authClient.auth.signOut();

            return new Response(
                JSON.stringify({
                    success: false,
                    message: 'Identitas akun tidak cocok.'
                }),
                {
                    status: 403,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }

        // Pastikan jenis login sesuai dengan role.
        if (
            body.userType === 'student' &&
            profile.role !== 'student'
        ) {
            await authClient.auth.signOut();

            return new Response(
                JSON.stringify({
                    success: false,
                    message: 'Akun bukan akun peserta.'
                }),
                {
                    status: 403,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }

        if (
            body.userType === 'staff' &&
            !['admin', 'teacher', 'proctor'].includes(profile.role)
        ) {
            await authClient.auth.signOut();

            return new Response(
                JSON.stringify({
                    success: false,
                    message: 'Akun bukan akun petugas.'
                }),
                {
                    status: 403,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }

        // Respons harus sesuai dengan authService.js frontend.
        // Token hanya dikirim kepada pengguna yang berhasil login.
        const responseBody = {
            success: true,
            message: 'Login berhasil.',

            session: {
                access_token: authData.session.access_token,
                refresh_token: authData.session.refresh_token,
                expires_at: authData.session.expires_at,
                expires_in: authData.session.expires_in,
                token_type: authData.session.token_type
            },

            profile: {
                id: profile.id,
                email: profile.email,
                full_name: profile.full_name,
                role: profile.role,
                is_active: profile.is_active,
                student_id: studentId
            }
        };

        return new Response(
            JSON.stringify(responseBody),
            {
                status: 200,
                headers: {
                    ...corsHeaders,
                    'Content-Type': 'application/json',
                    'Cache-Control': 'no-store'
                }
            }
        );

    } catch (error) {
        console.error('[AUTH LOGIN ERROR]', error);

        return new Response(
            JSON.stringify({
                success: false,
                message: 'Terjadi kesalahan saat login. Silakan coba kembali.'
            }),
            {
                status: 500,
                headers: {
                    ...corsHeaders,
                    'Content-Type': 'application/json',
                    'Cache-Control': 'no-store'
                }
            }
        );
    }
});
