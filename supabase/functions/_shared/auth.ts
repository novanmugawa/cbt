
/**
 * CBT ASTS - Authentication & Authorization
 * SMK Muhammadiyah 3 Wates
 *
 * Memverifikasi JWT Supabase dan hak akses pengguna.
 *
 * Semua pemeriksaan akses penting wajib dilakukan di backend.
 */

import {
    createClient,
    type User
} from 'https://esm.sh/@supabase/supabase-js@2';

export type UserRole =
    | 'admin'
    | 'teacher'
    | 'proctor'
    | 'student';

export interface AuthenticatedUser {
    id: string;
    email: string | null;
    role: UserRole;
    fullName: string;
    isActive: boolean;
    user: User;
}

export interface AuthResult {
    success: boolean;
    user?: AuthenticatedUser;
    error?: string;
    status?: number;
}

const VALID_ROLES: UserRole[] = [
    'admin',
    'teacher',
    'proctor',
    'student'
];

/**
 * Membuat Supabase client untuk memverifikasi token pengguna.
 *
 * Gunakan anon/publishable key untuk pemeriksaan identitas.
 * Jangan menggunakan service role key untuk memverifikasi
 * identitas pengguna.
 */
function getAuthClient() {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey =
        Deno.env.get('SUPABASE_ANON_KEY') ||
        Deno.env.get('SUPABASE_PUBLISHABLE_KEY');

    if (!supabaseUrl || !anonKey) {
        throw new Error('Konfigurasi autentikasi server belum lengkap.');
    }

    return createClient(supabaseUrl, anonKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
        }
    });
}

/**
 * Mengambil token Bearer dari request.
 */
export function getBearerToken(req: Request): string | null {
    const authorization = req.headers.get('Authorization');

    if (!authorization) return null;

    const match = authorization.match(/^Bearer\s+(.+)$/i);

    return match?.[1]?.trim() || null;
}

/**
 * Memverifikasi JWT dan mengambil profil pengguna.
 */
export async function authenticateRequest(
    req: Request
): Promise<AuthResult> {
    try {
        const token = getBearerToken(req);

        if (!token) {
            return {
                success: false,
                error: 'Token autentikasi tidak ditemukan.',
                status: 401
            };
        }

        const supabase = getAuthClient();

        const {
            data: { user },
            error: authError
        } = await supabase.auth.getUser(token);

        if (authError || !user) {
            return {
                success: false,
                error: 'Sesi login tidak valid atau telah kedaluwarsa.',
                status: 401
            };
        }

        const {
            data: profile,
            error: profileError
        } = await supabase
            .from('profiles')
            .select('id, full_name, role, is_active')
            .eq('id', user.id)
            .maybeSingle();

        if (profileError) {
            console.error('Profile lookup error:', profileError);

            return {
                success: false,
                error: 'Gagal memverifikasi profil pengguna.',
                status: 500
            };
        }

        if (!profile) {
            return {
                success: false,
                error: 'Profil pengguna tidak ditemukan.',
                status: 403
            };
        }

        if (!VALID_ROLES.includes(profile.role as UserRole)) {
            return {
                success: false,
                error: 'Peran pengguna tidak valid.',
                status: 403
            };
        }

        if (profile.is_active === false) {
            return {
                success: false,
                error: 'Akun Anda tidak aktif. Hubungi administrator.',
                status: 403
            };
        }

        return {
            success: true,
            user: {
                id: user.id,
                email: user.email || null,
                role: profile.role as UserRole,
                fullName: profile.full_name || '',
                isActive: profile.is_active !== false,
                user
            }
        };

    } catch (error) {
        console.error('Authentication error:', error);

        return {
            success: false,
            error: 'Terjadi kesalahan saat memeriksa autentikasi.',
            status: 500
        };
    }
}

/**
 * Memeriksa apakah pengguna memiliki salah satu role.
 */
export function hasRole(
    user: AuthenticatedUser,
    allowedRoles: UserRole[]
): boolean {
    return allowedRoles.includes(user.role);
}

/**
 * Middleware sederhana untuk membatasi role.
 *
 * Contoh:
 * const result = await requireRole(req, ['admin']);
 */
export async function requireRole(
    req: Request,
    allowedRoles: UserRole[]
): Promise<AuthResult> {
    const result = await authenticateRequest(req);

    if (!result.success || !result.user) {
        return result;
    }

    if (!hasRole(result.user, allowedRoles)) {
        return {
            success: false,
            error: 'Anda tidak memiliki izin untuk mengakses layanan ini.',
            status: 403
        };
    }

    return result;
}

/**
 * Shortcut khusus Admin.
 */
export async function requireAdmin(
    req: Request
): Promise<AuthResult> {
    return requireRole(req, ['admin']);
}

/**
 * Shortcut khusus Guru.
 */
export async function requireTeacher(
    req: Request
): Promise<AuthResult> {
    return requireRole(req, ['teacher']);
}

/**
 * Shortcut khusus Proktor.
 */
export async function requireProctor(
    req: Request
): Promise<AuthResult> {
    return requireRole(req, ['proctor', 'admin']);
}

/**
 * Shortcut khusus Peserta.
 */
export async function requireStudent(
    req: Request
): Promise<AuthResult> {
    return requireRole(req, ['student']);
}

/**
 * Memeriksa apakah pengguna termasuk petugas.
 */
export function isStaff(user: AuthenticatedUser): boolean {
    return ['admin', 'teacher', 'proctor'].includes(user.role);
}

/**
 * Memeriksa apakah pengguna merupakan peserta.
 */
export function isStudent(user: AuthenticatedUser): boolean {
    return user.role === 'student';
}

/**
 * Memeriksa apakah pengguna merupakan administrator.
 */
export function isAdmin(user: AuthenticatedUser): boolean {
    return user.role === 'admin';
}
