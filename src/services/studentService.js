
import { getSupabase } from './supabase.js';

/**
 * Student Service
 * Mengelola data peserta CBT ASTS.
 */

const STUDENT_TABLE = 'students';

/**
 * Mengambil data peserta berdasarkan ID.
 */
export async function getStudentById(studentId) {
    if (!studentId) {
        throw new Error('ID peserta wajib diisi.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(STUDENT_TABLE)
        .select(`
            id,
            profile_id,
            nis,
            full_name,
            class_id,
            is_active,
            created_at,
            updated_at,
            classes (
                id,
                name,
                grade,
                major
            )
        `)
        .eq('id', studentId)
        .single();

    if (error) {
        throw new Error(error.message || 'Data peserta tidak ditemukan.');
    }

    return data;
}

/**
 * Mengambil data peserta yang sedang login.
 *
 * profiles.id diasumsikan terhubung dengan students.profile_id.
 */
export async function getMyStudentData() {
    const supabase = getSupabase();

    const { data: authData, error: authError } =
        await supabase.auth.getUser();

    if (authError || !authData.user) {
        throw new Error('Silakan login terlebih dahulu.');
    }

    const { data, error } = await supabase
        .from(STUDENT_TABLE)
        .select(`
            id,
            profile_id,
            nis,
            full_name,
            class_id,
            is_active,
            classes (
                id,
                name,
                grade,
                major
            )
        `)
        .eq('profile_id', authData.user.id)
        .single();

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil data peserta.'
        );
    }

    if (!data.is_active) {
        throw new Error('Akun peserta tidak aktif.');
    }

    return data;
}

/**
 * Mencari peserta berdasarkan NIS.
 */
export async function getStudentByNIS(nis) {
    if (!nis) {
        throw new Error('NIS wajib diisi.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(STUDENT_TABLE)
        .select(`
            id,
            nis,
            full_name,
            class_id,
            is_active,
            classes (
                id,
                name,
                grade,
                major
            )
        `)
        .eq('nis', nis.trim())
        .maybeSingle();

    if (error) {
        throw new Error(error.message || 'Gagal mencari peserta.');
    }

    return data;
}

/**
 * Mengambil daftar peserta dalam satu kelas.
 */
export async function getStudentsByClass(classId) {
    if (!classId) {
        throw new Error('Kelas wajib dipilih.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(STUDENT_TABLE)
        .select(`
            id,
            nis,
            full_name,
            class_id,
            is_active
        `)
        .eq('class_id', classId)
        .order('full_name', { ascending: true });

    if (error) {
        throw new Error(error.message || 'Gagal mengambil daftar peserta.');
    }

    return data || [];
}

/**
 * Mengambil daftar seluruh peserta.
 * Untuk kebutuhan administrasi.
 *
 * Pastikan RLS hanya mengizinkan petugas yang berwenang.
 */
export async function getAllStudents({
    search = '',
    classId = null,
    page = 1,
    limit = 50
} = {}) {
    const supabase = getSupabase();

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(
        100,
        Math.max(1, Number(limit) || 50)
    );

    const from = (safePage - 1) * safeLimit;
    const to = from + safeLimit - 1;

    let query = supabase
        .from(STUDENT_TABLE)
        .select(`
            id,
            nis,
            full_name,
            class_id,
            is_active,
            classes (
                id,
                name,
                grade,
                major
            )
        `, { count: 'exact' });

    if (search.trim()) {
        const keyword = search.trim().replace(/[,%()]/g, '');
        query = query.ilike('full_name', `%${keyword}%`);
    }

    if (classId) {
        query = query.eq('class_id', classId);
    }

    const { data, error, count } = await query
        .order('full_name', { ascending: true })
        .range(from, to);

    if (error) {
        throw new Error(error.message || 'Gagal mengambil data peserta.');
    }

    return {
        students: data || [],
        total: count || 0,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil((count || 0) / safeLimit)
    };
}

/**
 * Menghitung jumlah peserta aktif.
 */
export async function countActiveStudents() {
    const supabase = getSupabase();

    const { count, error } = await supabase
        .from(STUDENT_TABLE)
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true);

    if (error) {
        throw new Error(error.message || 'Gagal menghitung peserta.');
    }

    return count || 0;
}

/**
 * Memeriksa status akun peserta.
 */
export async function isStudentActive(studentId) {
    const student = await getStudentById(studentId);

    return Boolean(student?.is_active);
}
