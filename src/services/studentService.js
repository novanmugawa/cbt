import { getSupabase } from './supabase.js';

/**
 * Student Service
 * Skema aktual:
 * - students.student_number, profile_id, class_id, room_id, is_active
 * - profiles.full_name, username
 * - classes.grade_level, major
 */

const STUDENT_TABLE = 'students';

function oneRelation(value) {
    return Array.isArray(value) ? (value[0] || null) : (value || null);
}

function normalizeStudent(row) {
    if (!row) return null;

    const profile = oneRelation(row.profiles);
    const classData = oneRelation(row.classes);

    return {
        ...row,
        nis: row.student_number || '',
        full_name: profile?.full_name || '',
        username: profile?.username || '',
        classes: classData ? {
            ...classData,
            grade: classData.grade_level || '',
            grade_level: classData.grade_level || ''
        } : null,
        class_name: classData?.name || '-'
    };
}

const STUDENT_SELECT = `
    id,
    profile_id,
    student_number,
    class_id,
    room_id,
    is_active,
    created_at,
    updated_at,
    profiles (
        id,
        username,
        full_name,
        role,
        is_active
    ),
    classes (
        id,
        name,
        grade_level,
        major
    )
`;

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
        .select(STUDENT_SELECT)
        .eq('id', studentId)
        .single();

    if (error) {
        throw new Error(error.message || 'Data peserta tidak ditemukan.');
    }

    return normalizeStudent(data);
}

/**
 * Mengambil data peserta yang sedang login.
 */
export async function getMyStudentData() {
    const supabase = getSupabase();
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
        throw new Error('Silakan login terlebih dahulu.');
    }

    const { data, error } = await supabase
        .from(STUDENT_TABLE)
        .select(STUDENT_SELECT)
        .eq('profile_id', authData.user.id)
        .single();

    if (error) {
        throw new Error(error.message || 'Gagal mengambil data peserta.');
    }

    if (!data.is_active) {
        throw new Error('Data peserta tidak aktif.');
    }

    const student = normalizeStudent(data);
    if (student.profiles?.is_active === false) {
        throw new Error('Akun peserta tidak aktif.');
    }

    return student;
}

/**
 * Mencari peserta berdasarkan NIS/nomor induk.
 * NIS dipetakan ke kolom aktual students.student_number.
 */
export async function getStudentByNIS(nis) {
    if (!nis) {
        throw new Error('NIS wajib diisi.');
    }

    const supabase = getSupabase();
    const { data, error } = await supabase
        .from(STUDENT_TABLE)
        .select(STUDENT_SELECT)
        .eq('student_number', nis.trim())
        .maybeSingle();

    if (error) {
        throw new Error(error.message || 'Gagal mencari peserta.');
    }

    return normalizeStudent(data);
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
        .select(STUDENT_SELECT)
        .eq('class_id', classId)
        .order('created_at', { ascending: false });

    if (error) {
        throw new Error(error.message || 'Gagal mengambil daftar peserta.');
    }

    return (data || [])
        .map(normalizeStudent)
        .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'));
}

/**
 * Mengambil daftar peserta untuk kebutuhan administrasi.
 * Filter search menggunakan nomor induk karena kolom full_name
 * berada di tabel profiles, bukan students.
 */
export async function getAllStudents({
    search = '',
    classId = null,
    page = 1,
    limit = 50
} = {}) {
    const supabase = getSupabase();
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const from = (safePage - 1) * safeLimit;
    const to = from + safeLimit - 1;

    let query = supabase
        .from(STUDENT_TABLE)
        .select(STUDENT_SELECT, { count: 'exact' });

    if (search.trim()) {
        const keyword = search.trim().replace(/[,%()]/g, '');
        const [
            { data: numberMatches, error: numberError },
            { data: profileMatches, error: profileError }
        ] = await Promise.all([
            supabase.from(STUDENT_TABLE).select('id')
                .ilike('student_number', `%${keyword}%`),
            supabase.from('profiles').select('id')
                .ilike('full_name', `%${keyword}%`)
        ]);

        if (numberError || profileError) {
            throw new Error(numberError?.message || profileError?.message || 'Gagal mencari peserta.');
        }

        const profileIds = (profileMatches || []).map(item => item.id);
        let profileStudentIds = [];
        if (profileIds.length) {
            const { data: linkedStudents, error: linkedError } = await supabase
                .from(STUDENT_TABLE)
                .select('id')
                .in('profile_id', profileIds);
            if (linkedError) throw new Error(linkedError.message || 'Gagal mencari peserta berdasarkan nama.');
            profileStudentIds = (linkedStudents || []).map(item => item.id);
        }

        const studentIds = [...new Set([
            ...(numberMatches || []).map(item => item.id),
            ...profileStudentIds
        ])];

        if (!studentIds.length) {
            return { students: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
        }
        query = query.in('id', studentIds);
    }

    if (classId) {
        query = query.eq('class_id', classId);
    }

    const { data, error, count } = await query
        .order('created_at', { ascending: false })
        .range(from, to);

    if (error) {
        throw new Error(error.message || 'Gagal mengambil data peserta.');
    }

    const students = (data || [])
        .map(normalizeStudent)
        .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'));

    return {
        students,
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
 * Memeriksa status peserta.
 */
export async function isStudentActive(studentId) {
    const student = await getStudentById(studentId);
    return Boolean(student?.is_active && student?.profiles?.is_active !== false);
}
