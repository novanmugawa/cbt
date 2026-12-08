
/**
 * CBT ASTS - Admin Create Account
 * SMK Muhammadiyah 3 Wates
 *
 * Membuat akun peserta dan petugas melalui Supabase Auth.
 * Hanya Admin yang dapat menggunakan endpoint ini.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import {
    handleCors,
    getCorsHeaders
} from '../_shared/cors.ts';

import {
    authenticateRequest
} from '../_shared/auth.ts';

import {
    isValidEmail,
    isValidPassword,
    isValidRole,
    isValidUsername,
    isValidUUID,
    isValidNIS,
    isValidFullName,
    isValidPhone
} from '../_shared/validation.ts';

interface CreateAccountRequest {
    full_name: string;
    role: 'admin' | 'teacher' | 'proctor' | 'student';
    password: string;
    email?: string;
    username?: string;
    nis?: string;
    class_id?: string;
    phone?: string;
}

function response(
    body: Record<string, unknown>,
    status: number,
    origin: string | null
): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            ...getCorsHeaders(origin),
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        }
    });
}

function getAdminClient() {
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!url || !serviceKey) {
        throw new Error('Konfigurasi Supabase server belum lengkap.');
    }

    return createClient(url, serviceKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false
        }
    });
}

function validateInput(
    input: CreateAccountRequest
): string | null {
    if (!input || typeof input !== 'object') {
        return 'Data akun tidak valid.';
    }

    if (!isValidFullName(input.full_name)) {
        return 'Nama lengkap wajib diisi.';
    }

    if (!isValidRole(input.role)) {
        return 'Peran akun tidak valid.';
    }

    if (!isValidPassword(input.password)) {
        return 'Password harus terdiri dari 8-128 karakter.';
    }

    if (input.role === 'student') {
        if (!isValidUsername(input.username)) {
            return 'Username peserta harus 4-30 karakter.';
        }

        if (!isValidNIS(input.nis)) {
            return 'NIS harus terdiri dari 4-30 angka.';
        }

        if (!isValidUUID(input.class_id)) {
            return 'ID kelas peserta tidak valid.';
        }
    } else {
        if (!isValidEmail(input.email)) {
            return 'Email petugas tidak valid.';
        }
    }

    if (!isValidPhone(input.phone)) {
        return 'Nomor telepon tidak valid.';
    }

    return null;
}

Deno.serve(async (req: Request) => {
    const origin = req.headers.get('origin');

    const corsResponse = handleCors(req);

    if (corsResponse) return corsResponse;

    if (req.method !== 'POST') {
        return response({
            success: false,
            message: 'Metode HTTP tidak diizinkan.'
        }, 405, origin);
    }

    try {
        // 1. Verifikasi identitas pengguna.
        const auth = await authenticateRequest(req);

        if (!auth.success || !auth.user) {
            return response({
                success: false,
                message: auth.error || 'Autentikasi gagal.'
            }, auth.status || 401, origin);
        }

        // 2. Hanya Admin yang dapat membuat akun.
        if (auth.user.role !== 'admin') {
            return response({
                success: false,
                message: 'Hanya administrator yang dapat membuat akun.'
            }, 403, origin);
        }

        // 3. Validasi request.
        const contentType = req.headers.get('content-type') || '';

        if (!contentType.toLowerCase().includes('application/json')) {
            return response({
                success: false,
                message: 'Permintaan harus menggunakan JSON.'
            }, 415, origin);
        }

        const input = await req.json() as CreateAccountRequest;

        const validationError = validateInput(input);

        if (validationError) {
            return response({
                success: false,
                message: validationError
            }, 422, origin);
        }

        const admin = getAdminClient();

        const normalizedRole = input.role;
        const isStudent = normalizedRole === 'student';

        const email = isStudent
            ? `student.${input.username!.toLowerCase()}@cbt.local`
            : input.email!.trim().toLowerCase();

        /**
         * Email internal peserta harus unik.
         * Jangan gunakan alamat email sekolah sungguhan
         * sebagai alamat internal peserta.
         */
        if (isStudent) {
            const { data: existingStudent } = await admin
                .from('students')
                .select('id')
                .eq('username', input.username!.trim())
                .maybeSingle();

            if (existingStudent) {
                return response({
                    success: false,
                    message: 'Username peserta sudah digunakan.'
                }, 409, origin);
            }

            const { data: existingNis } = await admin
                .from('students')
                .select('id')
                .eq('nis', input.nis!.trim())
                .maybeSingle();

            if (existingNis) {
                return response({
                    success: false,
                    message: 'NIS sudah terdaftar.'
                }, 409, origin);
            }

            // Pastikan kelas tersedia.
            const { data: classData, error: classError } = await admin
                .from('classes')
                .select('id')
                .eq('id', input.class_id!)
                .maybeSingle();

            if (classError || !classData) {
                return response({
                    success: false,
                    message: 'Kelas tidak ditemukan.'
                }, 404, origin);
            }
        } else {
            const { data: existingProfile, error: profileError } = await admin
                .from('profiles')
                .select('id')
                .eq('email', email)
                .maybeSingle();

            if (profileError) {
                throw profileError;
            }

            if (existingProfile) {
                return response({
                    success: false,
                    message: 'Email sudah digunakan.'
                }, 409, origin);
            }
        }

        /**
         * 4. Buat akun Supabase Auth.
         */
        const { data: authData, error: createAuthError } =
            await admin.auth.admin.createUser({
                email,
                password: input.password,
                email_confirm: true,
                user_metadata: {
                    full_name: input.full_name.trim()
                }
            });

        if (createAuthError || !authData.user) {
            console.error('Create Auth user error:', createAuthError);

            return response({
                success: false,
                message: 'Gagal membuat akun autentikasi.'
            }, 400, origin);
        }

        const userId = authData.user.id;

        /**
         * 5. Simpan profil pengguna.
         *
         * Trigger on_auth_user_created mungkin sudah membuat
         * profil awal. Karena itu gunakan upsert.
         */
        const { error: profileInsertError } = await admin
            .from('profiles')
            .upsert({
                id: userId,
                full_name: input.full_name.trim(),
                email,
                phone: input.phone?.trim() || null,
                role: normalizedRole,
                is_active: true
            }, {
                onConflict: 'id'
            });

        if (profileInsertError) {
            console.error('Profile insert error:', profileInsertError);

            await admin.auth.admin.deleteUser(userId);

            return response({
                success: false,
                message: 'Gagal menyimpan profil. Akun Auth dibatalkan.'
            }, 500, origin);
        }

        /**
         * 6. Jika peserta, simpan data siswa.
         */
        if (isStudent) {
            const { error: studentInsertError } = await admin
                .from('students')
                .insert({
                    profile_id: userId,
                    nis: input.nis!.trim(),
                    username: input.username!.trim(),
                    class_id: input.class_id!,
                    is_active: true
                });

            if (studentInsertError) {
                console.error('Student insert error:', studentInsertError);

                await admin.auth.admin.deleteUser(userId);

                return response({
                    success: false,
                    message: 'Gagal menyimpan data peserta. Akun Auth dibatalkan.'
                }, 500, origin);
            }
        }

        /**
         * 7. Audit log.
         */
        const { error: auditError } = await admin
            .from('audit_logs')
            .insert({
                user_id: auth.user.id,
                action: 'CREATE_ACCOUNT',
                table_name: isStudent ? 'students' : 'profiles',
                record_id: userId,
                new_data: {
                    role: normalizedRole,
                    full_name: input.full_name.trim(),
                    ...(isStudent
                        ? { nis: input.nis, username: input.username }
                        : { email })
                }
            });

        if (auditError) {
            // Pembuatan akun sudah berhasil.
            // Audit log gagal harus dicatat untuk pemeriksaan,
            // tetapi tidak menghapus akun yang telah dibuat.
            console.error('Audit log error:', auditError);
        }

        return response({
            success: true,
            message: 'Akun berhasil dibuat.',
            account: {
                id: userId,
                full_name: input.full_name.trim(),
                role: normalizedRole,
                email: isStudent ? null : email,
                username: isStudent ? input.username : null,
                nis: isStudent ? input.nis : null,
                class_id: isStudent ? input.class_id : null,
                is_active: true
            }
        }, 201, origin);

    } catch (error) {
        console.error('[ADMIN CREATE ACCOUNT ERROR]', error);

        return response({
            success: false,
            message: 'Terjadi kesalahan pada server.'
        }, 500, origin);
    }
});
