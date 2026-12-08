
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

/**
 * Mengambil hasil ujian berdasarkan ID sesi.
 */
export async function getResultBySession(sessionId) {
    if (!sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    const supabase = getSupabase();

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
        throw new Error(
            error.message || 'Gagal mengambil hasil ujian.'
        );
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
    const safeLimit = Math.min(
        100,
        Math.max(1, Number(limit) || 20)
    );

    const from = (safePage - 1) * safeLimit;
    const to = from + safeLimit - 1;

    const { data: authData, error: authError } =
        await supabase.auth.getUser();

    if (authError || !authData.user) {
        throw new Error('Silakan login terlebih dahulu.');
    }

    const { data: student, error: studentError } =
        await supabase
            .from('students')
            .select('id')
            .eq('profile_id', authData.user.id)
            .single();

    if (studentError || !student) {
        throw new Error('Data peserta tidak ditemukan.');
    }

    const { data, error, count } = await supabase
        .from(SESSION_TABLE)
        .select(`
            id,
            exam_id,
            status,
            started_at,
            submitted_at,
            exams (
                id,
                title,
                subject_id,
                subjects (
                    name
                )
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
        .eq('student_id', student.id)
        .in('status', ['submitted', 'auto_submitted'])
        .order('submitted_at', { ascending: false })
        .range(from, to);

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil riwayat hasil ujian.'
        );
    }

    return {
        results: data || [],
        total: count || 0,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil((count || 0) / safeLimit)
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
    let totalScore = 0;

    for (const item of results) {
        const result = item.exam_results?.[0];

        if (!result) continue;

        completed++;

        if (result.essay_graded) {
            graded++;
        } else {
            pendingGrading++;
        }

        totalScore += Number(result.total_score || 0);
    }

    return {
        totalExams: completed,
        graded,
        pendingGrading,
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
                nis,
                full_name,
                classes (
                    name
                )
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

    return {
        results: data || [],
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

        scores.push(Number(result.total_score || 0));

        if (result.essay_graded) {
            graded++;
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
