
import { getSupabase } from './supabase.js';

/**
 * Result Service - CBT ASTS
 *
 * Mengelola hasil dan rekap penilaian ujian.
 *
 * Penilaian pilihan ganda dan esai dilakukan di backend.
 * Browser peserta hanya boleh membaca hasil yang diizinkan.
 */

const RESULT_TABLE = 'exam_results';
const SESSION_TABLE = 'exam_sessions';

async function getStudentExamList(payload = {}) {
    const supabase = getSupabase();
    const { data, error } = await supabase.functions.invoke('exam-list', {
        body: payload
    });

    if (error) {
        throw new Error(error.message || 'Gagal mengambil hasil ujian peserta.');
    }
    if (data?.success === false) {
        throw new Error(data.message || 'Hasil ujian tidak dapat diambil.');
    }

    return data?.data ?? data ?? {};
}

function normalizeStudentResult(item) {
    const result = {
        id: item.session_id,
        session_id: item.session_id,
        exam_id: item.exam_id,
        status: item.status || 'submitted',
        submitted_at: item.submitted_at || null,
        exams: {
            id: item.exam_id,
            title: item.exam_title || '-',
            subjects: { name: item.subject_name || '-' }
        },
        exam_results: [{
            session_id: item.session_id,
            mcq_score: item.mcq_score ?? null,
            essay_score: item.essay_score ?? null,
            total_score: item.total_score ?? null,
            max_score: item.max_score ?? null,
            essay_graded: item.essay_graded === true,
            finalized_at: item.finalized_at || null
        }]
    };
    return result;
}

/**
 * Mengambil hasil ujian berdasarkan ID sesi.
 */
export async function getResultBySession(sessionId) {
    if (!sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();

    if (authData?.user) {
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', authData.user.id)
            .maybeSingle();

        if (profile?.role === 'student') {
            const payload = await getStudentExamList({ resultSessionId: sessionId });
            const result = payload.result;
            if (!result) return null;
            return {
                id: result.session_id,
                ...result
            };
        }
    }

    const { data, error } = await supabase
        .from(RESULT_TABLE)
        .select(`
            id,
            session_id,
            mcq_score,
            essay_score,
            total_score,
            max_score,
            essay_graded,
            finalized_at,
            created_at,
            updated_at
        `)
        .eq('session_id', sessionId)
        .maybeSingle();

    if (error) {
        throw new Error(error.message || 'Gagal mengambil hasil ujian.');
    }

    return data;
}

/**
 * Mengambil hasil ujian milik peserta yang sedang login.
 *
 * Akses harus dibatasi menggunakan RLS.
 */
export async function getMyExamResults({
    page = 1,
    limit = 20
} = {}) {
    const supabase = getSupabase();
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const from = (safePage - 1) * safeLimit;
    const payload = await getStudentExamList({});
    const allResults = Array.isArray(payload.results) ? payload.results : [];
    const results = allResults
        .slice(from, from + safeLimit)
        .map(normalizeStudentResult);

    return {
        results,
        total: allResults.length,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(allResults.length / safeLimit)
    };
}

/**
 * Mengambil ringkasan nilai peserta.
 */
export async function getMyResultSummary() {
    const response = await getMyExamResults({
        page: 1,
        limit: 100
    });

    const results = response.results;

    let completed = 0;
    let pendingGrading = 0;
    let graded = 0;
    let hiddenResults = 0;
    let totalScore = 0;

    for (const item of results) {
        const result = item.exam_results?.[0];

        if (!result) continue;
        if (item.status === 'hidden') {
            hiddenResults++;
            continue;
        }

        if (result.essay_graded) {
            graded++;
            const maxScore = Number(result.max_score || 0);
            if (maxScore > 0) {
                totalScore += (Number(result.total_score || 0) / maxScore) * 100;
                completed++;
            }
        } else {
            pendingGrading++;
        }
    }

    return {
        totalExams: results.length,
        graded,
        pendingGrading,
        hiddenResults,
        averageScore: completed
            ? Number((totalScore / completed).toFixed(2))
            : 0
    };
}

/**
 * Mengambil rekap hasil ujian untuk petugas.
 *
 * Akses hanya untuk petugas yang berwenang.
 * Pastikan RLS dan kebijakan akses database sudah benar.
 */
export async function getExamResults(examId, {
    page = 1,
    limit = 50
} = {}) {
    if (!examId) {
        throw new Error('ID ujian wajib diisi.');
    }

    const supabase = getSupabase();

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(
        100,
        Math.max(1, Number(limit) || 50)
    );

    const from = (safePage - 1) * safeLimit;
    const to = from + safeLimit - 1;

    const { data, error, count } = await supabase
        .from(SESSION_TABLE)
        .select(`
            id,
            student_id,
            status,
            started_at,
            submitted_at,
            students (
                student_number,
                profiles (full_name),
                classes (name)
            ),
            exam_results (
                id,
                mcq_score,
                essay_score,
                total_score,
                max_score,
                essay_graded,
                finalized_at
            )
        `, { count: 'exact' })
        .eq('exam_id', examId)
        .in('status', ['submitted', 'auto_submitted'])
        .order('submitted_at', { ascending: false })
        .range(from, to);

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil rekap nilai.'
        );
    }

    const results = (data || []).map(item => {
        const student = Array.isArray(item.students) ? item.students[0] : item.students;
        const profile = Array.isArray(student?.profiles) ? student.profiles[0] : student?.profiles;
        return {
            ...item,
            students: student ? {
                ...student,
                nis: student.student_number || '',
                full_name: profile?.full_name || '-'
            } : null
        };
    });

    return {
        results,
        total: count || 0,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil((count || 0) / safeLimit)
    };
}

/**
 * Menghitung statistik hasil ujian.
 */
export async function getExamResultStatistics(examId) {
    if (!examId) {
        throw new Error('ID ujian wajib diisi.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(SESSION_TABLE)
        .select(`
            status,
            exam_results (
                total_score,
                max_score,
                essay_graded
            )
        `)
        .eq('exam_id', examId)
        .in('status', ['submitted', 'auto_submitted']);

    if (error) {
        throw new Error(
            error.message || 'Gagal menghitung statistik ujian.'
        );
    }

    const scores = [];
    let graded = 0;
    let pendingGrading = 0;

    for (const session of data || []) {
        const result = session.exam_results?.[0];

        if (!result) continue;

        if (result.essay_graded) {
            graded++;
            const maxScore = Number(result.max_score || 0);
            if (maxScore > 0) {
                scores.push((Number(result.total_score || 0) / maxScore) * 100);
            }
        } else {
            pendingGrading++;
        }
    }

    const total = scores.length;
    const sum = scores.reduce((a, b) => a + b, 0);

    return {
        totalParticipants: total,
        graded,
        pendingGrading,
        averageScore: total
            ? Number((sum / total).toFixed(2))
            : 0,
        highestScore: total ? Math.max(...scores) : 0,
        lowestScore: total ? Math.min(...scores) : 0
    };
}

/**
 * Mengambil status koreksi esai.
 */
export async function getEssayGradingStatus(sessionId) {
    const result = await getResultBySession(sessionId);

    if (!result) {
        return {
            available: false,
            graded: false
        };
    }

    return {
        available: true,
        graded: Boolean(result.essay_graded),
        essayScore: Number(result.essay_score || 0),
        finalizedAt: result.finalized_at
    };
}


/**
 * Rekap hasil satu ujian untuk Admin.
 * Sumbernya view read-only v_export_exam_results yang sudah disediakan
 * migrasi 028; semua aturan RLS view tetap berlaku.
 */
export async function getAdminExamResults(examId) {
    if (!examId) throw new Error('Pilih ujian terlebih dahulu.');
    const supabase = getSupabase();
    const { data, error } = await supabase
        .from('v_export_exam_results')
        .select(`
            row_number,
            exam_id,
            exam_title,
            student_number,
            student_name,
            class_name,
            grade_level,
            mcq_score,
            essay_score,
            total_score,
            max_score,
            score_percentage,
            essay_grading_status,
            submission_type,
            finalized_at,
            session_status
        `)
        .eq('exam_id', examId)
        .order('class_name', { ascending: true, nullsFirst: false })
        .order('student_name', { ascending: true })
        .limit(1000);

    if (error) {
        throw new Error(error.message || 'Gagal mengambil rekap hasil ujian Admin.');
    }
    return data || [];
}


/**
 * Daftar seluruh ujian lintas tahun pelajaran untuk rekap Admin,
 * termasuk ujian yang sudah diarsipkan. Tidak membatasi ke periode aktif.
 */
export async function getAdminResultExamOptions() {
    const supabase = getSupabase();
    const { data, error } = await supabase
        .from('exams')
        .select(`
            id,
            title,
            status,
            starts_at,
            academic_year_id,
            subjects (name),
            academic_years (name, semester)
        `)
        .order('starts_at', { ascending: false, nullsFirst: false })
        .limit(500);

    if (error) {
        throw new Error(error.message || 'Gagal mengambil daftar ujian untuk rekap Admin.');
    }

    return (data || []).map(item => {
        const subject = Array.isArray(item.subjects) ? item.subjects[0] : item.subjects;
        const period = Array.isArray(item.academic_years) ? item.academic_years[0] : item.academic_years;
        return {
            ...item,
            subject_name: subject?.name || '',
            academic_year_name: period?.name || '',
            semester: period?.semester || ''
        };
    });
}
