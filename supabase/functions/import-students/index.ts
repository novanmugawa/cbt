
/**
 * CBT ASTS - Import Students
 * SMK Muhammadiyah 3 Wates
 *
 * Import massal peserta didik dan pembuatan akun login.
 *
 * Keamanan:
 * - Hanya admin.
 * - Service role hanya di backend.
 * - Password tidak disimpan sebagai teks biasa.
 * - Akun Auth dihapus jika insert data siswa gagal.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { authenticateRequest } from '../_shared/auth.ts';
import { handleCors, getCorsHeaders } from '../_shared/cors.ts';

interface StudentImportRow {
    nis: string;
    full_name: string;
    username: string;
    password: string;
    class_id?: string;
    class_name?: string;
    email?: string;
    phone?: string;
    is_active?: boolean;
}

interface ImportRequest {
    students: StudentImportRow[];
}

interface ImportResult {
    row: number;
    nis: string;
    name: string;
    success: boolean;
    message: string;
}

function respond(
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
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!url || !key) {
        throw new Error('Konfigurasi database server belum lengkap.');
    }

    return createClient(url, key, {
        auth: {
            persistSession: false,
            autoRefreshToken: false
        }
    });
}

function cleanString(value: unknown): string {
    return String(value ?? '').trim();
}

function validUsername(value: string): boolean {
    return /^[a-zA-Z0-9._-]{4,30}$/.test(value);
}

function validNis(value: string): boolean {
    return /^[0-9]{4,30}$/.test(value);
}

function validEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validPhone(value: string): boolean {
    return /^[0-9+()\-\s]{8,20}$/.test(value);
}

function validUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
    const origin = req.headers.get('origin');

    const corsResponse = handleCors(req);
    if (corsResponse) return corsResponse;

    if (req.method !== 'POST') {
        return respond({
            success: false,
            message: 'Metode HTTP tidak diizinkan.'
        }, 405, origin);
    }

    try {
        // 1. Autentikasi admin.
        const auth = await authenticateRequest(req);

        if (!auth.success || !auth.user) {
            return respond({
                success: false,
                message: auth.error || 'Silakan login terlebih dahulu.'
            }, auth.status || 401, origin);
        }

        if (auth.user.role !== 'admin') {
            return respond({
                success: false,
                message: 'Hanya administrator yang dapat mengimpor peserta.'
            }, 403, origin);
        }

        // 2. Baca dan validasi payload.
        const input = await req.json() as ImportRequest;

        if (!input || !Array.isArray(input.students)) {
            return respond({
                success: false,
                message: 'Format data impor tidak valid.'
            }, 422, origin);
        }

        if (input.students.length === 0) {
            return respond({
                success: false,
                message: 'Tidak ada data peserta untuk diimpor.'
            }, 422, origin);
        }

        if (input.students.length > 5000) {
            return respond({
                success: false,
                message: 'Maksimal 5000 peserta dalam satu proses impor.'
            }, 422, origin);
        }

        const emailDomain = cleanString(
            Deno.env.get('STUDENT_AUTH_EMAIL_DOMAIN')
        ).toLowerCase();

        if (!emailDomain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(emailDomain)) {
            return respond({
                success: false,
                message: 'Domain email akun peserta belum dikonfigurasi di server.'
            }, 500, origin);
        }

        const db = getAdminClient();

        // 3. Validasi awal dan duplikasi dalam file.
        const results: ImportResult[] = [];
        const validRows: {
            row: number;
            data: StudentImportRow;
            authEmail: string;
        }[] = [];

        const seenNis = new Set<string>();
        const seenUsernames = new Set<string>();

        for (let i = 0; i < input.students.length; i++) {
            const raw = input.students[i];

            const nis = cleanString(raw?.nis);
            const fullName = cleanString(raw?.full_name);
            const username = cleanString(raw?.username).toLowerCase();
            const password = cleanString(raw?.password);
            const classId = cleanString(raw?.class_id);
            const className = cleanString(raw?.class_name);
            const email = cleanString(raw?.email).toLowerCase();
            const phone = cleanString(raw?.phone);

            const fail = (message: string) => {
                results.push({
                    row: i + 1,
                    nis,
                    name: fullName,
                    success: false,
                    message
                });
            };

            if (!validNis(nis)) {
                fail('NIS harus berupa angka 4–30 digit.');
                continue;
            }

            if (fullName.length < 2 || fullName.length > 150) {
                fail('Nama peserta harus berisi 2–150 karakter.');
                continue;
            }

            if (!validUsername(username)) {
                fail('Username harus 4–30 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.');
                continue;
            }

            if (password.length < 8 || password.length > 72) {
                fail('Password harus 8–72 karakter.');
                continue;
            }

            if (email && !validEmail(email)) {
                fail('Format email tidak valid.');
                continue;
            }

            if (phone && !validPhone(phone)) {
                fail('Format nomor telepon tidak valid.');
                continue;
            }

            if (classId && !validUuid(classId)) {
                fail('ID kelas tidak valid.');
                continue;
            }

            if (!classId && !className) {
                fail('Kelas harus diisi.');
                continue;
            }

            if (seenNis.has(nis)) {
                fail('NIS duplikat di dalam file impor.');
                continue;
            }

            if (seenUsernames.has(username)) {
                fail('Username duplikat di dalam file impor.');
                continue;
            }

            seenNis.add(nis);
            seenUsernames.add(username);

            // Supabase Auth membutuhkan email atau nomor telepon.
            // Untuk peserta tanpa email pribadi, gunakan domain
            // internal yang dikonfigurasi administrator.
            const authEmail = email || `${username}@${emailDomain}`;

            validRows.push({
                row: i + 1,
                data: {
                    nis,
                    full_name: fullName,
                    username,
                    password,
                    class_id: classId || undefined,
                    class_name: className || undefined,
                    email: email || undefined,
                    phone: phone || undefined,
                    is_active: raw.is_active !== false
                },
                authEmail
            });
        }

        // 4. Periksa kelas yang tersedia.
        const classIds = [
            ...new Set(
                validRows
                    .map(item => item.data.class_id)
                    .filter(Boolean)
            )
        ] as string[];

        const classNames = [
            ...new Set(
                validRows
                    .filter(item => !item.data.class_id)
                    .map(item => item.data.class_name!.toLowerCase())
            )
        ];

        const classMap = new Map<string, string>();

        if (classIds.length > 0) {
            const { data: classes, error } = await db
                .from('classes')
                .select('id, name')
                .in('id', classIds);

            if (error) throw error;

            for (const item of classes || []) {
                classMap.set(item.id, item.id);
            }
        }

        if (classNames.length > 0) {
            const { data: classes, error } = await db
                .from('classes')
                .select('id, name');

            if (error) throw error;

            for (const item of classes || []) {
                classMap.set(
                    cleanString(item.name).toLowerCase(),
                    item.id
                );
            }
        }

        const rowsToImport = validRows.filter(item => {
            const key = item.data.class_id ||
                item.data.class_name!.toLowerCase();

            if (!classMap.has(key)) {
                results.push({
                    row: item.row,
                    nis: item.data.nis,
                    name: item.data.full_name,
                    success: false,
                    message: 'Kelas tidak ditemukan di database.'
                });
                return false;
            }

            return true;
        });

        // 5. Periksa NIS dan username yang sudah ada.
        const nisList = rowsToImport.map(item => item.data.nis);
        const usernameList = rowsToImport.map(item => item.data.username);

        const existingNis = new Set<string>();
        const existingUsernames = new Set<string>();

        for (let i = 0; i < nisList.length; i += 500) {
            const batch = nisList.slice(i, i + 500);

            const { data, error } = await db
                .from('students')
                .select('nis')
                .in('nis', batch);

            if (error) throw error;

            for (const item of data || []) {
                existingNis.add(String(item.nis));
            }
        }

        for (let i = 0; i < usernameList.length; i += 500) {
            const batch = usernameList.slice(i, i + 500);

            const { data, error } = await db
                .from('students')
                .select('username')
                .in('username', batch);

            if (error) throw error;

            for (const item of data || []) {
                existingUsernames.add(String(item.username).toLowerCase());
            }
        }

        const uniqueRows = rowsToImport.filter(item => {
            const nisExists = existingNis.has(item.data.nis);
            const usernameExists = existingUsernames.has(
                item.data.username
            );

            if (nisExists || usernameExists) {
                results.push({
                    row: item.row,
                    nis: item.data.nis,
                    name: item.data.full_name,
                    success: false,
                    message: nisExists
                        ? 'NIS sudah terdaftar.'
                        : 'Username sudah digunakan.'
                });
                return false;
            }

            return true;
        });

        // 6. Buat akun Auth dan data siswa.
        let importedCount = 0;

        for (const item of uniqueRows) {
            const data = item.data;
            const classKey = data.class_id ||
                data.class_name!.toLowerCase();

            const classId = classMap.get(classKey);

            let createdUserId: string | null = null;

            try {
                // Buat akun Supabase Auth.
                const { data: authData, error: authError } =
                    await db.auth.admin.createUser({
                        email: item.authEmail,
                        password: data.password,
                        email_confirm: true,
                        user_metadata: {
                            full_name: data.full_name,
                            role: 'student',
                            username: data.username
                        }
                    });

                if (authError) throw authError;

                if (!authData.user) {
                    throw new Error('Akun login gagal dibuat.');
                }

                createdUserId = authData.user.id;

                // Buat profil peserta.
                const { error: profileError } = await db
                    .from('profiles')
                    .upsert({
                        id: createdUserId,
                        full_name: data.full_name,
                        email: item.authEmail,
                        role: 'student',
                        is_active: data.is_active
                    });

                if (profileError) throw profileError;

                // Buat data peserta.
                const { error: studentError } = await db
                    .from('students')
                    .insert({
                        profile_id: createdUserId,
                        nis: data.nis,
                        username: data.username,
                        class_id: classId,
                        is_active: data.is_active
                    });

                if (studentError) throw studentError;

                importedCount++;

                results.push({
                    row: item.row,
                    nis: data.nis,
                    name: data.full_name,
                    success: true,
                    message: 'Peserta berhasil diimpor.'
                });

            } catch (error) {
                console.error(
                    `Import student row ${item.row}:`,
                    error
                );

                // Rollback akun Auth jika penyimpanan gagal.
                if (createdUserId) {
                    try {
                        await db.auth.admin.deleteUser(createdUserId);
                    } catch (rollbackError) {
                        console.error(
                            'Rollback Auth error:',
                            rollbackError
                        );
                    }
                }

                results.push({
                    row: item.row,
                    nis: data.nis,
                    name: data.full_name,
                    success: false,
                    message: 'Gagal membuat akun atau menyimpan data peserta. Periksa data dan konfigurasi database.'
                });
            }
        }

        // 7. Rekap hasil impor.
        const failedCount = results.filter(
            item => !item.success
        ).length;

        return respond({
            success: true,
            message: 'Proses impor peserta selesai.',
            summary: {
                total_rows: input.students.length,
                imported: importedCount,
                failed: failedCount
            },
            results
        }, 200, origin);

    } catch (error) {
        console.error('[IMPORT STUDENTS ERROR]', error);

        return respond({
            success: false,
            message: 'Proses impor peserta gagal. Periksa konfigurasi database.'
        }, 500, origin);
    }
});
