
import { supabase, isSupabaseConfigured } from './supabase.js';

/**
 * CBT ASTS - Admin Service
 *
 * Layanan data administrator:
 * - Dashboard statistik
 * - Data siswa
 * - Data kelas
 * - Data guru
 * - Mata pelajaran
 * - Ujian
 * - Bank soal
 * - Aktivitas sistem
 *
 * Operasi sensitif menggunakan Edge Function.
 * Jangan pernah menaruh service_role key di frontend.
 */

function getClient() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase belum dikonfigurasi.');
    }

    return supabase;
}

function errorMessage(error) {
    if (!error) return 'Terjadi kesalahan.';

    if (error.code === '23505') {
        return 'Data sudah tersedia atau terjadi duplikasi.';
    }

    if (error.code === '23503') {
        return 'Data tidak dapat diproses karena masih memiliki relasi.';
    }

    if (error.code === '42501') {
        return 'Anda tidak memiliki izin untuk melakukan tindakan ini.';
    }

    return error.message || 'Terjadi kesalahan pada database.';
}

function normalizeResult(data, error) {
    if (error) {
        return {
            success: false,
            message: errorMessage(error),
            data: null
        };
    }

    return {
        success: true,
        data
    };
}

function clampLimit(value, fallback = 100) {
    return Math.min(Math.max(Number(value) || fallback, 1), 1000);
}

/**
 * Mengambil jumlah data dari tabel.
 */
async function countRows(table, filters = []) {
    const client = getClient();

    let query = client
        .from(table)
        .select('id', { count: 'exact', head: true });

    filters.forEach(filter => {
        query = query.eq(filter.column, filter.value);
    });

    const { count, error } = await query;

    if (error) throw error;

    return count || 0;
}

/**
 * Mengambil statistik utama dashboard admin.
 */
export async function getAdminDashboardStats() {
    try {
        const [
            totalStudents,
            activeStudents,
            totalClasses,
            totalTeachers,
            totalSubjects,
            totalExams,
            activeExams,
            totalQuestions,
            totalSessions,
            submittedSessions
        ] = await Promise.all([
            countRows('students'),
            countRows('students', [
                { column: 'is_active', value: true }
            ]),
            countRows('classes'),
            countRows('profiles', [
                { column: 'role', value: 'teacher' }
            ]),
            countRows('subjects'),
            countRows('exams'),
            countRows('exams', [
                { column: 'status', value: 'active' }
            ]),
            countRows('questions'),
            countRows('exam_sessions'),
            countRows('exam_sessions', [
                { column: 'status', value: 'submitted' }
            ])
        ]);

        return {
            success: true,
            stats: {
                totalStudents,
                activeStudents,
                inactiveStudents: totalStudents - activeStudents,
                totalClasses,
                totalTeachers,
                totalSubjects,
                totalExams,
                activeExams,
                totalQuestions,
                totalSessions,
                submittedSessions
            }
        };
    } catch (error) {
        console.error('getAdminDashboardStats:', error);

        return {
            success: false,
            message: errorMessage(error),
            stats: {}
        };
    }
}

/**
 * Mengambil data siswa.
 */
export async function getAdminStudents(filters = {}) {
    try {
        const client = getClient();

        let query = client
            .from('students')
            .select(`
                id,
                profile_id,
                student_number,
                class_id,
                is_active,
                created_at,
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
            `);

        if (filters.classId) {
            query = query.eq('class_id', filters.classId);
        }

        if (filters.active !== undefined) {
            query = query.eq('is_active', filters.active);
        }

        if (filters.search) {
            const keyword = String(filters.search).trim().replace(/[%_,]/g, '');
            const [
                { data: numberMatches, error: numberError },
                { data: profileMatches, error: profileError }
            ] = await Promise.all([
                client.from('students').select('id').ilike('student_number', `%${keyword}%`),
                client.from('profiles').select('id').ilike('full_name', `%${keyword}%`)
            ]);
            if (numberError || profileError) throw numberError || profileError;

            let nameMatchIds = [];
            const profileIds = (profileMatches || []).map(item => item.id);
            if (profileIds.length) {
                const { data: linked, error: linkedError } = await client
                    .from('students').select('id').in('profile_id', profileIds);
                if (linkedError) throw linkedError;
                nameMatchIds = (linked || []).map(item => item.id);
            }
            const studentIds = [...new Set([
                ...(numberMatches || []).map(item => item.id),
                ...nameMatchIds
            ])];
            if (!studentIds.length) {
                return { success: true, data: [], count: 0 };
            }
            query = query.in('id', studentIds);
        }

        const { data, error } = await query
            .order('created_at', { ascending: false })
            .range(
                Number(filters.from || 0),
                Number(filters.from || 0) + clampLimit(filters.limit) - 1
            );

        if (error) throw error;

        const students = (data || []).map(item => ({
            id: item.id,
            profile_id: item.profile_id,
            nis: item.student_number,
            student_number: item.student_number,
            username: item.profiles?.username || '',
            full_name: item.profiles?.full_name || '-',
            email: '',
            phone: '',
            class_id: item.class_id,
            class_name: item.classes?.name || '-',
            major: item.classes?.major || '',
            is_active: item.is_active,
            created_at: item.created_at
        }));

        return {
            success: true,
            data: students,
            count: students.length
        };
    } catch (error) {
        console.error('getAdminStudents:', error);

        return {
            success: false,
            message: errorMessage(error),
            data: [],
            count: 0
        };
    }
}

/**
 * Mengambil data kelas.
 */
export async function getAdminClasses(filters = {}) {
    try {
        const client = getClient();

        let query = client
            .from('classes')
            .select(`
                id,
                name,
                grade_level,
                major,
                is_active,
                students(id)
            `);

        if (filters.active !== undefined) {
            query = query.eq('is_active', filters.active);
        }

        const { data, error } = await query
            .order('name', { ascending: true })
            .limit(clampLimit(filters.limit));

        if (error) throw error;

        return {
            success: true,
            data: (data || []).map(item => ({
                id: item.id,
                name: item.name,
                grade: item.grade_level,
                grade_level: item.grade_level,
                major: item.major,
                academic_year: '',
                capacity: null,
                student_count: item.students?.length || 0,
                is_active: item.is_active
            }))
        };
    } catch (error) {
        console.error('getAdminClasses:', error);

        return {
            success: false,
            message: errorMessage(error),
            data: []
        };
    }
}

/**
 * Mengambil daftar guru dari relasi teacher_subjects.
 * Satu guru dapat memiliki lebih dari satu mata pelajaran.
 */
export async function getAdminTeachers() {
    const result = await invokeAdminFunction('admin-manage-teacher', {
        action: 'list'
    });
    return {
        success: result.success,
        data: Array.isArray(result.data) ? result.data : [],
        message: result.message || ''
    };
}
/**
 * Mengambil mata pelajaran.
 */
export async function getAdminSubjects(filters = {}) {
    try {
        const client = getClient();

        let query = client
            .from('subjects')
            .select('id,name,code,description,is_active,created_at');

        if (filters.active !== undefined) {
            query = query.eq('is_active', filters.active);
        }

        const { data, error } = await query
            .order('name', { ascending: true })
            .limit(clampLimit(filters.limit));

        if (error) throw error;

        return {
            success: true,
            data: (data || []).map(item => ({
                ...item,
                subject_code: item.code || ''
            }))
        };
    } catch (error) {
        console.error('getAdminSubjects:', error);

        return {
            success: false,
            message: errorMessage(error),
            data: []
        };
    }
}

/**
 * Mengambil periode akademik aktif langsung dari tabel sumber.
 * Digunakan oleh form ujian agar tidak bergantung pada payload dashboard.
 */
export async function getActiveAcademicPeriod() {
    try {
        const client = getClient();
        const { data, error } = await client
            .from('academic_years')
            .select('id,name,semester')
            .eq('is_active', true)
            .maybeSingle();

        if (error) throw error;
        if (!data) {
            return { success: false, message: 'Belum ada periode akademik aktif.', data: null };
        }
        if (!String(data.name || '').trim() || !String(data.semester || '').trim()) {
            return { success: false, message: 'Nama tahun pelajaran atau semester pada periode aktif belum lengkap.', data: null };
        }
        return { success: true, data };
    } catch (error) {
        console.error('getActiveAcademicPeriod:', error);
        return { success: false, message: errorMessage(error), data: null };
    }
}

/**
 * Mengambil daftar ujian.
 */
export async function getAdminExams(filters = {}) {
    try {
        const client = getClient();
        const { data: activePeriod, error: periodError } = await client
            .from('academic_years')
            .select('id')
            .eq('is_active', true)
            .maybeSingle();
        if (periodError) throw periodError;
        if (!activePeriod) return { success: true, data: [] };

        let query = client
            .from('exams')
            .select(`
                id,
                title,
                instructions,
                academic_year_id,
                subject_id,
                starts_at,
                ends_at,
                duration_minutes,
                status,
                shuffle_questions,
                shuffle_options,
                max_mcq_questions,
                max_essay_questions,
                max_violations,
                violation_policy,
                fullscreen_required,
                heartbeat_seconds,
                show_result_immediately,
                subjects (id, name),
                academic_years (name, semester),
                exam_assignments (
                    student_id,
                    students (class_id)
                )
            `)
            .eq('academic_year_id', activePeriod.id);

        if (filters.subjectId) {
            query = query.eq('subject_id', filters.subjectId);
        }

        if (filters.excludeArchived === true) {
            query = query.neq('status', 'archived');
        }

        if (filters.active === true) {
            query = query.in('status', ['published', 'active']);
        } else if (filters.active === false) {
            query = query.in('status', ['draft', 'closed', 'archived']);
        }

        const { data, error } = await query
            .order('starts_at', { ascending: false, nullsFirst: false })
            .limit(clampLimit(filters.limit));

        if (error) throw error;

        return {
            success: true,
            data: (data || []).map(item => ({
                ...item,
                start_time: item.starts_at,
                end_time: item.ends_at,
                description: item.instructions || '',
                academic_year: item.academic_years?.name || '',
                semester: item.academic_years?.semester || '',
                class_ids: [...new Set((item.exam_assignments || [])
                    .map(link => link.students?.class_id)
                    .filter(Boolean))],
                question_limit: Number(item.max_mcq_questions || 0) + Number(item.max_essay_questions || 0),
                randomize_questions: item.shuffle_questions !== false,
                randomize_options: item.shuffle_options !== false,
                is_active: ['published', 'active'].includes(item.status),
                subject_name: item.subjects?.name || '-'
            }))
        };
    } catch (error) {
        console.error('getAdminExams:', error);

        return {
            success: false,
            message: errorMessage(error),
            data: []
        };
    }
}

/**
 * Menghitung soal aktif per mata pelajaran untuk validasi konfigurasi ujian.
 */
export async function getAdminQuestionAvailability(subjectId) {
    try {
        if (!subjectId) return { success: false, message: 'Mata pelajaran belum dipilih.', data: null };
        const client = getClient();
        const [mcqResult, essayResult] = await Promise.all([
            client.from('questions').select('id', { count: 'exact', head: true })
                .eq('subject_id', subjectId).eq('question_type', 'mcq').eq('is_active', true),
            client.from('questions').select('id', { count: 'exact', head: true })
                .eq('subject_id', subjectId).eq('question_type', 'essay').eq('is_active', true)
        ]);
        if (mcqResult.error) throw mcqResult.error;
        if (essayResult.error) throw essayResult.error;
        return { success: true, data: { mcq: mcqResult.count || 0, essay: essayResult.count || 0 } };
    } catch (error) {
        console.error('getAdminQuestionAvailability:', error);
        return { success: false, message: errorMessage(error), data: null };
    }
}

/**
 * Mengambil bank soal.
 * Kunci jawaban tidak dikirim dalam fungsi daftar ini.
 */
export async function getAdminQuestions(filters = {}) {
    try {
        const client = getClient();
        let query = client
            .from('questions')
            .select(`
                id, subject_id, question_type, question_text, question_media,
                points, essay_rubric, is_active, created_at,
                subjects (name),
                question_options!question_options_question_id_fkey (
                    id, option_label, option_text, option_media, is_correct, sort_order
                )
            `);
        if (filters.subjectId) query = query.eq('subject_id', filters.subjectId);
        if (filters.questionType) {
            query = query.eq('question_type', filters.questionType);
        }
        if (filters.active !== undefined) query = query.eq('is_active', filters.active);
        const { data, error } = await query
            .order('created_at', { ascending: false })
            .range(Number(filters.from || 0), Number(filters.from || 0) + clampLimit(filters.limit) - 1);
        if (error) throw error;
        return {
            success: true,
            data: (data || []).map(item => ({
                ...item,
                question_type: item.question_type,
                question_media: typeof item.question_media === 'string'
                    ? item.question_media : (Array.isArray(item.question_media)
                        ? (item.question_media[0]?.url || '')
                        : (item.question_media?.url || '')),
                essay_rubric: typeof item.essay_rubric === 'string'
                    ? item.essay_rubric : (item.essay_rubric?.description || item.essay_rubric?.text || ''),
                subject_name: item.subjects?.name || '-',
                options: (item.question_options || [])
                    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
                    .map(option => ({
                        ...option,
                        option_media: typeof option.option_media === 'string'
                            ? option.option_media : (Array.isArray(option.option_media)
                                ? (option.option_media[0]?.url || '')
                                : (option.option_media?.url || ''))
                    }))
            }))
        };
    } catch (error) {
        console.error('getAdminQuestions:', error);
        return { success: false, message: errorMessage(error), data: [] };
    }
}

/**
 * Membuat atau mengubah data melalui Edge Function.
 * Nama function harus tersedia dan dideploy di Supabase.
 */
async function invokeAdminFunction(functionName, payload = {}) {
    try {
        const client = getClient();

        // Ambil access token dari sesi login aktif dan kirim secara eksplisit.
        // Ini mencegah Edge Function menerima request tanpa header Authorization.
        const { data: sessionData, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;

        const accessToken = sessionData?.session?.access_token;
        if (!accessToken) {
            throw new Error('Sesi login tidak ditemukan. Silakan login kembali sebagai Admin.');
        }

        const { data, error } = await client.functions.invoke(
            functionName,
            {
                body: payload,
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        );

        if (error) throw error;

        if (!data?.success) {
            throw new Error(
                data?.message || 'Permintaan administrator gagal.'
            );
        }

        return {
            success: true,
            data: data.data || null,
            message: data.message || 'Operasi berhasil.'
        };
    } catch (error) {
        console.error(`${functionName}:`, error);

        // Supabase FunctionsHttpError menyimpan response Edge Function
        // pada error.context. Baca pesan server agar pengguna mendapat
        // alasan sebenarnya (mis. soal sudah dipakai pada sesi ujian).
        let serverMessage = '';
        try {
            const response = error?.context;
            if (response && typeof response.clone === 'function') {
                const body = await response.clone().json();
                serverMessage = body?.message ||
                    body?.error?.message ||
                    body?.details ||
                    '';
            }
        } catch {
            // Gunakan pesan standar jika response bukan JSON.
        }

        return {
            success: false,
            message: serverMessage || errorMessage(error),
            data: null
        };
    }
}

/**
 * Mengambil daftar akun petugas dari tabel profiles.
 * Email tidak ditampilkan karena kredensial email dikelola Supabase Auth.
 */
export async function getAdminStaffAccounts() {
    const result = await invokeAdminFunction('admin-manage-account', { action: 'list' });
    if (!result.success) return { success: false, message: result.message, data: [] };
    return { success: true, data: Array.isArray(result.data) ? result.data : [] };
}

export async function updateAdminStaffAccount(accountId, payload) {
    if (!accountId) return { success: false, message: 'ID akun wajib diisi.' };
    return invokeAdminFunction('admin-manage-account', {
        action: 'update',
        account_id: accountId,
        data: {
            full_name: String(payload.full_name || '').trim(),
            username: String(payload.username || '').trim(),
            email: String(payload.email || '').trim().toLowerCase(),
            role: payload.role,
            is_active: payload.is_active !== false
        }
    });
}

export async function toggleAdminStaffAccountStatus(accountId, isActive) {
    if (!accountId || typeof isActive !== 'boolean') {
        return { success: false, message: 'ID akun dan status aktif wajib diisi.' };
    }
    return invokeAdminFunction('admin-manage-account', {
        action: 'set_status', account_id: accountId, is_active: isActive
    });
}

export async function deleteAdminStaffAccount(accountId) {
    if (!accountId) return { success: false, message: 'ID akun wajib diisi.' };
    return invokeAdminFunction('admin-manage-account', {
        action: 'permanent_delete', account_id: accountId
    });
}

/**
 * Membuat akun petugas (Admin, Guru, atau Proktor) melalui Edge Function.
 * Akun peserta tetap dibuat melalui menu Data Siswa.
 */
export async function resetAdminStaffPassword(userId, newPassword) {
    if (!userId) return { success: false, message: 'ID akun wajib diisi.' };
    if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
        return { success: false, message: 'Password harus 8–72 karakter.' };
    }
    return invokeAdminFunction('admin-reset-password', {
        userId,
        newPassword
    });
}

export async function createAdminStaffAccount(payload) {
    if (!payload || !['admin', 'teacher', 'proctor'].includes(payload.role)) {
        return { success: false, message: 'Peran akun petugas tidak valid.' };
    }
    return invokeAdminFunction('admin-create-account', {
        fullName: String(payload.full_name || '').trim(),
        username: String(payload.username || '').trim(),
        email: String(payload.email || '').trim().toLowerCase(),
        password: String(payload.password || ''),
        role: payload.role
    });
}

/**
 * Membuat dan mengelola akun guru melalui Edge Function tepercaya.
 */
export async function createAdminTeacher(payload) {
    return invokeAdminFunction('admin-manage-teacher', {
        action: 'create',
        data: {
            full_name: payload.full_name,
            nip: payload.nip,
            email: payload.email,
            password: payload.password,
            subject_ids: payload.subject_ids || [],
            is_active: payload.is_active !== false
        }
    });
}

export async function updateAdminTeacher(teacherId, payload) {
    if (!teacherId) return { success: false, message: 'ID guru wajib diisi.' };
    return invokeAdminFunction('admin-manage-teacher', {
        action: 'update',
        teacher_id: teacherId,
        data: {
            full_name: payload.full_name,
            nip: payload.nip,
            email: payload.email,
            subject_ids: payload.subject_ids || [],
            is_active: payload.is_active !== false
        }
    });
}

export async function deleteAdminTeacher(teacherId) {
    if (!teacherId) return { success: false, message: 'ID guru wajib diisi.' };
    return invokeAdminFunction('admin-manage-teacher', {
        action: 'permanent_delete',
        teacher_id: teacherId
    });
}

export async function toggleAdminTeacherStatus(teacherId, isActive) {
    if (!teacherId || typeof isActive !== 'boolean') {
        return { success: false, message: 'ID guru dan status aktif wajib diisi.' };
    }
    return invokeAdminFunction('admin-manage-teacher', {
        action: 'set_status',
        teacher_id: teacherId,
        is_active: isActive
    });
}

/**
 * Membuat akun siswa melalui backend tepercaya.
 */
export async function createAdminStudent(payload) {
    return invokeAdminFunction('admin-manage-student', {
        action: 'create',
        data: {
            nis: payload.nis ?? payload.student_number,
            full_name: payload.full_name,
            class_id: payload.class_id,
            password: payload.password
        }
    });
}

/**
 * Memperbarui nama dan kelas siswa. NIS dipertahankan sebagai username login.
 */
export async function updateAdminStudent(studentId, payload) {
    if (!studentId) return { success: false, message: 'ID siswa wajib diisi.' };
    return invokeAdminFunction('admin-manage-student', {
        action: 'update',
        student_id: studentId,
        data: {
            nis: payload.nis ?? payload.student_number,
            full_name: payload.full_name,
            class_id: payload.class_id
        }
    });
}

/**
 * Menonaktifkan siswa tanpa menghapus riwayat ujian atau hasil asesmen.
 */
export async function deleteAdminStudent(studentId) {
    if (!studentId) return { success: false, message: 'ID siswa wajib diisi.' };
    return invokeAdminFunction('admin-manage-student', {
        action: 'deactivate',
        student_id: studentId
    });
}

export async function toggleAdminStudentStatus(studentId, isActive) {
    if (!studentId || typeof isActive !== 'boolean') {
        return { success: false, message: 'ID siswa dan status aktif wajib diisi.' };
    }
    return invokeAdminFunction('admin-manage-student', {
        action: 'set_status',
        student_id: studentId,
        is_active: isActive
    });
}

/**
 * Impor akun siswa secara bertahap melalui Edge Function.
 * Maksimal 100 baris per permintaan.
 */
export async function importAdminStudents(students) {
    if (!Array.isArray(students) || students.length < 1 || students.length > 100) {
        return { success: false, message: 'Impor harus berisi 1 sampai 100 siswa.' };
    }
    return invokeAdminFunction('admin-manage-student', {
        action: 'import',
        students
    });
}

/**
 * Membuat kelas.
 */
export async function createAdminClass(payload) {
    return invokeAdminFunction('admin-manage-catalog', {
        resource: 'class', action: 'create', data: {
            name: payload.name,
            grade_level: payload.grade_level ?? payload.grade,
            major: payload.major,
            is_active: payload.is_active
        }
    });
}

/**
 * Memperbarui kelas.
 */
export async function updateAdminClass(classId, payload) {
    return invokeAdminFunction('admin-manage-catalog', {
        resource: 'class', action: 'update', class_id: classId, data: {
            name: payload.name,
            grade_level: payload.grade_level ?? payload.grade,
            major: payload.major,
            is_active: payload.is_active
        }
    });
}

/**
 * Menghapus kelas.
 */
export async function deleteAdminClass(classId) {
    if (!classId) return { success: false, message: 'ID kelas wajib diisi.' };
    return invokeAdminFunction('admin-manage-catalog', {
        resource: 'class', action: 'delete', class_id: classId
    });
}

/**
 * Membuat atau memperbarui mata pelajaran.
 */
export async function saveAdminSubject(payload) {
    return invokeAdminFunction('admin-manage-catalog', {
        resource: 'subject',
        action: payload.id ? 'update' : 'create',
        subject_id: payload.id,
        data: {
            name: payload.name,
            subject_code: payload.subject_code ?? payload.code,
            description: payload.description,
            is_active: payload.is_active
        }
    });
}

/**
 * Menghapus mata pelajaran.
 */
export async function deleteAdminSubject(subjectId) {
    if (!subjectId) return { success: false, message: 'ID mata pelajaran wajib diisi.' };
    return invokeAdminFunction('admin-manage-catalog', {
        resource: 'subject', action: 'delete', subject_id: subjectId
    });
}

/**
 * Membuat atau memperbarui ujian.
 */
export async function saveAdminExam(payload) {
    const isUpdate = Boolean(payload?.id || payload?.exam_id);
    const examId = payload?.id || payload?.exam_id;
    const { id, exam_id, ...data } = payload || {};
    return invokeAdminFunction('admin-manage-exam', {
        action: isUpdate ? 'update' : 'create',
        exam_id: examId,
        data
    });
}

/**
 * Menghapus ujian.
 */
export async function deleteAdminExam(examId) {
    if (!examId) {
        return {
            success: false,
            message: 'ID ujian wajib diisi.'
        };
    }

    return invokeAdminFunction('admin-manage-exam', {
        action: 'delete',
        exam_id: examId
    });
}

/**
 * Membuat atau memperbarui soal.
 */
export async function importAdminQuestions(questions) {
    if (!Array.isArray(questions) || questions.length < 1 || questions.length > 100) {
        return { success: false, message: 'Impor harus berisi 1 sampai 100 soal.' };
    }
    return invokeAdminFunction('admin-manage-question', {
        action: 'import',
        questions
    });
}

export async function saveAdminQuestion(payload) {
    const isUpdate = Boolean(payload?.id);
    const { id, ...data } = payload || {};
    return invokeAdminFunction('admin-manage-question', {
        action: isUpdate ? 'update' : 'create',
        question_id: id || undefined,
        data
    });
}

/**
 * Mengaktifkan atau menonaktifkan soal.
 */
export async function toggleAdminQuestionStatus(questionId, isActive) {
    if (!questionId || typeof isActive !== 'boolean') {
        return { success: false, message: 'ID soal dan status wajib diisi.' };
    }
    return invokeAdminFunction('admin-manage-question', {
        action: 'set_status',
        question_id: questionId,
        is_active: isActive
    });
}

/**
 * Menghapus soal.
 */
export async function deleteAdminQuestion(questionId) {
    if (!questionId) {
        return {
            success: false,
            message: 'ID soal wajib diisi.'
        };
    }

    return invokeAdminFunction('admin-manage-question', {
        action: 'delete',
        question_id: questionId
    });
}

/**
 * Mengambil aktivitas administrator terbaru.
 */
export async function getAdminRecentActivities(limit = 20) {
    try {
        const client = getClient();

        const { data, error } = await client
            .from('audit_logs')
            .select(`
                id,
                actor_profile_id,
                action,
                entity_table,
                entity_id,
                details,
                created_at
            `)
            .order('created_at', { ascending: false })
            .limit(clampLimit(limit, 20));

        if (error) throw error;

        return {
            success: true,
            data: (data || []).map(item => ({
                ...item,
                type: 'info',
                title: String(item.action || 'Aktivitas sistem').replace(/_/g, ' '),
                description: item.entity_table
                    ? `Tabel: ${item.entity_table}`
                    : 'Aktivitas sistem'
            }))
        };
    } catch (error) {
        console.error('getAdminRecentActivities:', error);

        return {
            success: false,
            message: errorMessage(error),
            data: []
        };
    }
}

/**
 * Mengambil ringkasan aktivitas dan statistik admin.
 */
export async function getAdminDashboardData() {
    const [statsResult, activitiesResult] = await Promise.all([
        getAdminDashboardStats(),
        getAdminRecentActivities(10)
    ]);

    return {
        success: statsResult.success,
        stats: statsResult.stats || {},
        activities: activitiesResult.data || [],
        errors: [
            statsResult.success ? null : statsResult.message,
            activitiesResult.success ? null : activitiesResult.message
        ].filter(Boolean)
    };
}

/**
 * Mengaktifkan periode akademik baru tanpa menghapus riwayat semester lama.
 * RPC memvalidasi role admin, sesi berjalan, dan menulis audit log di server.
 */
export async function switchAcademicPeriod({ name, semester, startsOn = null, endsOn = null }) {
    try {
        const { data, error } = await getClient().rpc('admin_switch_academic_period', {
            p_name: name,
            p_semester: semester,
            p_starts_on: startsOn,
            p_ends_on: endsOn
        });
        if (error) throw error;
        if (!data || data.success !== true) {
            throw new Error(data?.message || 'Perpindahan semester gagal.');
        }
        return {
            success: true,
            data,
            message: `Semester aktif sekarang ${data.active_period?.name || name} Semester ${data.active_period?.semester || semester}.`
        };
    } catch (error) {
        console.error('switchAcademicPeriod:', error);
        return {
            success: false,
            message: error.message || 'Perpindahan semester gagal.'
        };
    }
}


/**
 * Manajemen ruang ujian: seluruh operasi perubahan divalidasi oleh Edge Function
 * yang memeriksa sesi Admin aktif dan menggunakan service role hanya di server.
 */
export async function getAdminRoomManagementData() {
    return invokeAdminFunction('admin-manage-room', { action: 'list' });
}

export async function manageAdminRoom(action, payload = {}) {
    const allowed = ['create', 'update', 'set_status', 'assign_student', 'unassign_student',
        'assign_proctor', 'unassign_proctor', 'delete'];
    if (!allowed.includes(action)) return { success: false, message: 'Operasi ruang tidak valid.' };
    return invokeAdminFunction('admin-manage-room', { action, ...payload });
}


/**
 * Mengambil log aktivitas dengan filter dan paginasi untuk Admin.
 */
export async function getAdminAuditLogs(filters = {}) {
    try {
        const client = getClient();
        const limit = clampLimit(filters.limit, 50);
        const offset = Math.max(0, Number(filters.offset) || 0);
        let query = client.from('audit_logs')
            .select('id,actor_profile_id,action,entity_table,entity_id,details,created_at', { count: 'exact' })
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);
        if (filters.search) query = query.ilike('action', `%${String(filters.search).trim().slice(0, 80)}%`);
        if (filters.actor && filters.actor !== 'all') query = query.eq('actor_profile_id', filters.actor);
        if (filters.from) query = query.gte('created_at', `${filters.from}T00:00:00`);
        if (filters.to) query = query.lte('created_at', `${filters.to}T23:59:59.999`);
        if (filters.role && filters.role !== 'all') {
            const { data: matchingProfiles, error: profileError } = await client.from('profiles').select('id').eq('role', filters.role);
            if (profileError) throw profileError;
            const ids = (matchingProfiles || []).map(profile => profile.id);
            if (!ids.length) return { success: true, data: [], count: 0 };
            query = query.in('actor_profile_id', ids);
        }
        const { data, error, count } = await query;
        if (error) throw error;
        return { success: true, data: data || [], count: count || 0 };
    } catch (error) {
        console.error('getAdminAuditLogs:', error);
        return { success: false, message: errorMessage(error), data: [], count: 0 };
    }
}

/** Daftar profil untuk label/filter log aktivitas Admin. */
export async function getAdminAuditProfiles() {
    try {
        const { data, error } = await getClient().from('profiles')
            .select('id,full_name,username,role').order('full_name', { ascending: true });
        if (error) throw error;
        return { success: true, data: data || [] };
    } catch (error) {
        console.error('getAdminAuditProfiles:', error);
        return { success: false, message: errorMessage(error), data: [] };
    }
}
