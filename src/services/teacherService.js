
import { getSupabase } from './supabase.js';

/**
 * TEACHER SERVICE
 * Layanan data khusus Guru untuk CBT ASTS.
 *
 * Seluruh operasi sensitif dilakukan melalui Supabase Edge Functions.
 * Jangan menyimpan SUPABASE_SERVICE_ROLE_KEY di frontend.
 */

const FUNCTIONS = {
    dashboard: 'staff-dashboard-data',
    exams: 'staff-dashboard-data',
    pendingEssays: 'staff-dashboard-data',
    gradeEssay: 'exam-grade',
    results: 'staff-dashboard-data',
    scoreSummary: 'staff-dashboard-data'
};

/**
 * Memanggil Supabase Edge Function.
 */
async function callTeacherFunction(functionName, payload = {}) {
    const supabase = getSupabase();
    if (!supabase) {
        throw new Error('Koneksi Supabase belum dikonfigurasi.');
    }

    const { data, error } = await supabase.functions.invoke(
        functionName,
        { body: payload }
    );

    if (error) {
        throw new Error(error.message || 'Gagal menghubungi server.');
    }

    if (!data) {
        throw new Error('Server tidak memberikan respons.');
    }

    if (data.success === false) {
        throw new Error(data.message || 'Permintaan tidak dapat diproses.');
    }

    return data.data && typeof data.data === 'object'
        ? { ...data.data, success: data.success, message: data.message }
        : data;
}

/**
 * Mengambil data dashboard guru.
 */
export async function getTeacherDashboard() {
    const data = await callTeacherFunction(FUNCTIONS.dashboard);

    return {
        profile: data.profile || null,
        statistics: data.statistics || data.stats || {},
        assignedExams: data.assigned_exams || data.assignedExams || data.exams || [],
        pendingEssays: data.pending_essays || data.pendingEssays || [],
        recentResults: data.recent_results || data.recentResults || [],
        activities: data.activities || []
    };
}

/**
 * Mengambil daftar mata pelajaran yang diampu guru.
 */
export async function getMyTeachingSubjects() {
    const data = await callTeacherFunction(FUNCTIONS.dashboard);

    return data.subjects || [];
}

/**
 * Mengambil daftar ujian yang menjadi kewenangan guru.
 *
 * Filter opsional:
 * - subjectId
 * - classId
 * - status
 * - search
 */
export async function getTeacherExams(filters = {}) {
    const data = await callTeacherFunction(FUNCTIONS.exams);
    let exams = data.assigned_exams || [];
    if (filters.subjectId) exams = exams.filter(item => item.subject_id === filters.subjectId);
    if (filters.status && filters.status !== 'all') exams = exams.filter(item => item.status === filters.status);
    if (filters.search) {
        const keyword = filters.search.trim().toLocaleLowerCase('id-ID');
        exams = exams.filter(item =>
            String(item.title || item.exam_title || '').toLocaleLowerCase('id-ID').includes(keyword) ||
            String(item.subject_name || '').toLocaleLowerCase('id-ID').includes(keyword)
        );
    }
    return exams;
}

/**
 * Mengambil detail ujian milik guru.
 */
export async function getTeacherExamDetail(examId) {
    if (!examId) {
        throw new Error('ID ujian wajib diisi.');
    }

    const exams = await getTeacherExams();
    const exam = exams.find(item => item.id === examId);

    if (!exam) {
        throw new Error('Ujian tidak ditemukan atau bukan kewenangan Anda.');
    }

    return exam;
}

/**
 * Mengambil daftar jawaban esai yang perlu dikoreksi.
 *
 * Filter opsional:
 * - examId
 * - classId
 * - status: pending, graded, all
 * - search
 */
export async function getPendingEssays(filters = {}) {
    const data = await callTeacherFunction(FUNCTIONS.pendingEssays);
    let essays = data.pending_essays || [];
    if (filters.examId) essays = essays.filter(item => item.exam_id === filters.examId);
    if (filters.classId) essays = essays.filter(item => item.class_id === filters.classId);
    if (filters.status === 'pending') essays = essays.filter(item => !['graded', 'reviewed'].includes(item.grading_status));
    if (filters.status === 'graded') essays = essays.filter(item => ['graded', 'reviewed'].includes(item.grading_status));
    if (filters.search) {
        const keyword = filters.search.trim().toLocaleLowerCase('id-ID');
        essays = essays.filter(item =>
            [item.student_name, item.student_nis, item.class_name, item.exam_title, item.question_text]
                .some(value => String(value || '').toLocaleLowerCase('id-ID').includes(keyword))
        );
    }

    return essays.map(item => ({
        id: item.id,
        session_id: item.session_id,
        question_id: item.question_id,

        student_name: item.student_name || '-',
        student_nis: item.student_nis || '-',
        class_name: item.class_name || '-',

        exam_title: item.exam_title || '-',
        subject_name: item.subject_name || '-',

        question_text: item.question_text || '',
        answer_text: item.answer_text || '',

        essay_rubric: item.essay_rubric || '',
        max_points: Number(item.max_points || 0),

        score: item.score ?? null,
        feedback: item.feedback || '',
        grading_status: item.grading_status || 'pending'
    }));
}

/**
 * Mengambil detail jawaban esai untuk dikoreksi.
 */
export async function getEssayDetail(answerId) {
    if (!answerId) {
        throw new Error('ID jawaban esai wajib diisi.');
    }

    const data = await callTeacherFunction(FUNCTIONS.pendingEssays);
    return (data.pending_essays || []).find(item => item.id === answerId) || null;
}

/**
 * Validasi nilai esai.
 */
function validateEssayGrade({ score, maxPoints, feedback }) {
    const numericScore = Number(score);
    const numericMax = Number(maxPoints);

    if (!Number.isFinite(numericScore)) {
        throw new Error('Nilai esai harus berupa angka.');
    }

    if (!Number.isFinite(numericMax) || numericMax < 0) {
        throw new Error('Nilai maksimal soal tidak valid.');
    }

    if (numericScore < 0 || numericScore > numericMax) {
        throw new Error(
            `Nilai harus berada antara 0 sampai ${numericMax}.`
        );
    }

    if (feedback && String(feedback).length > 3000) {
        throw new Error('Catatan koreksi maksimal 3.000 karakter.');
    }

    return numericScore;
}

/**
 * Menyimpan hasil koreksi esai.
 *
 * Backend wajib memverifikasi:
 * - Identitas guru yang sedang login.
 * - Hak guru terhadap ujian/mata pelajaran.
 * - Jawaban esai benar-benar milik sesi ujian tersebut.
 * - Nilai tidak melebihi poin maksimal.
 */
export async function gradeEssay({
    answerId,
    score,
    maxPoints,
    feedback = ''
}) {
    if (!answerId) {
        throw new Error('ID jawaban esai wajib diisi.');
    }

    const validatedScore = validateEssayGrade({
        score,
        maxPoints,
        feedback
    });

    const supabase = getSupabase();
    const { data: answer, error: answerError } = await supabase
        .from('exam_answers')
        .select('session_id,question_id')
        .eq('id', answerId)
        .maybeSingle();

    if (answerError || !answer) {
        throw new Error(answerError?.message || 'Jawaban esai tidak ditemukan atau tidak dapat diakses.');
    }

    const data = await callTeacherFunction(FUNCTIONS.gradeEssay, {
        sessionId: answer.session_id,
        questionId: answer.question_id,
        awardedPoints: validatedScore,
        feedback: String(feedback).trim()
    });

    return {
        success: true,
        message: data.message || 'Nilai esai berhasil disimpan.',
        result: data.result || data.gradedAnswer || null
    };
}

/**
 * Mengoreksi beberapa jawaban esai secara berurutan.
 */
export async function gradeEssaysBatch(essays = []) {
    if (!Array.isArray(essays) || essays.length === 0) {
        throw new Error('Tidak ada jawaban esai yang akan dikoreksi.');
    }

    const results = [];

    for (const essay of essays) {
        try {
            const result = await gradeEssay({
                answerId: essay.answerId || essay.id,
                score: essay.score,
                maxPoints: essay.maxPoints,
                feedback: essay.feedback || ''
            });

            results.push({
                answerId: essay.answerId || essay.id,
                success: true,
                result
            });
        } catch (error) {
            results.push({
                answerId: essay.answerId || essay.id,
                success: false,
                message: error.message
            });
        }
    }

    return {
        total: results.length,
        successful: results.filter(item => item.success).length,
        failed: results.filter(item => !item.success).length,
        results
    };
}

/**
 * Mengambil hasil ujian yang dapat diakses guru.
 */
export async function getTeacherResults(filters = {}) {
    const data = await callTeacherFunction(FUNCTIONS.results);
    let rows = data.recent_results || [];
    if (filters.examId) rows = rows.filter(item => item.exam_id === filters.examId);
    if (filters.classId) rows = rows.filter(item => item.class_id === filters.classId);
    if (filters.subjectId) rows = rows.filter(item => item.subject_id === filters.subjectId);
    if (filters.status && filters.status !== 'all') rows = rows.filter(item => item.status === filters.status);
    if (filters.search) {
        const keyword = filters.search.trim().toLocaleLowerCase('id-ID');
        rows = rows.filter(item =>
            [item.student_name, item.student_nis, item.class_name, item.exam_title]
                .some(value => String(value || '').toLocaleLowerCase('id-ID').includes(keyword))
        );
    }
    const page = Math.max(1, Number(filters.page || 1));
    const limit = Math.min(100, Math.max(1, Number(filters.limit || 50)));
    const total = rows.length;
    rows = rows.slice((page - 1) * limit, page * limit);

    return {
        results: rows.map(item => ({
            id: item.id,
            student_name: item.student_name || '-',
            student_nis: item.student_nis || '-',
            class_name: item.class_name || '-',
            class_id: item.class_id || null,

            exam_id: item.exam_id || null,
            exam_title: item.exam_title || '-',
            subject_name: item.subject_name || '-',

            mcq_score: Number(item.mcq_score || 0),
            essay_score: item.essay_score == null
                ? null
                : Number(item.essay_score),

            final_score: item.final_score == null
                ? null
                : Number(item.final_score),

            status: item.status || 'submitted',
            submitted_at: item.submitted_at || null
        })),

        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
}

/**
 * Mengambil ringkasan nilai untuk analisis guru.
 */
export async function getTeacherScoreSummary(filters = {}) {
    const data = await callTeacherFunction(FUNCTIONS.scoreSummary);
    const summary = data.score_summary || {};

    return {
        totalParticipants: Number(summary.totalParticipants || 0),
        totalSubmitted: Number(summary.totalSubmitted || 0),
        totalGraded: Number(summary.totalGraded || 0),
        pendingGrading: Number(summary.pendingGrading || 0),

        averageScore: Number(summary.averageScore || 0),
        highestScore: Number(summary.highestScore || 0),
        lowestScore: Number(summary.lowestScore || 0),

        passed: Number(summary.passed || 0),
        notPassed: Number(summary.notPassed || 0),

        passingGrade: Number(summary.passingGrade || 75),
        distribution: summary.distribution || [],
        classSummary: summary.classSummary || []
    };
}

/**
 * Mengambil daftar kelas yang memiliki peserta pada ujian guru.
 */
export async function getTeacherExamClasses(examId = null) {
    const data = await callTeacherFunction(FUNCTIONS.results);
    const classes = new Map();

    for (const item of data.recent_results || []) {
        if (examId && item.exam_id !== examId) continue;

        const name = String(item.class_name || '').trim();
        const id = String(item.class_id || name).trim();
        if (!name || !id) continue;

        if (!classes.has(id)) {
            classes.set(id, { id, name });
        }
    }

    return [...classes.values()].sort((a, b) =>
        a.name.localeCompare(b.name, 'id')
    );
}

/**
 * Mengambil statistik koreksi esai.
 */
export async function getEssayGradingStatistics(examId = null) {
    const data = await callTeacherFunction(FUNCTIONS.pendingEssays);
    const essays = (data.pending_essays || []).filter(item => !examId || item.exam_id === examId);
    const graded = essays.filter(item => ['graded', 'reviewed'].includes(item.grading_status)).length;
    const pending = essays.length - graded;
    return {
        total: essays.length,
        pending,
        graded,
        progress: essays.length > 0 ? Math.round((graded / essays.length) * 100) : 0
    };
}

/**
 * Mengambil riwayat aktivitas guru.
 */
export async function getTeacherActivities(limit = 20) {
    const data = await callTeacherFunction(FUNCTIONS.dashboard);
    return (data.activities || []).slice(0, Math.min(100, Math.max(1, Number(limit))));
}

/**
 * Menghitung persentase penyelesaian koreksi.
 */
export function calculateGradingProgress(statistics = {}) {
    const total = Number(statistics.total || 0);
    const graded = Number(statistics.graded || 0);

    if (total <= 0) return 0;

    return Math.min(100, Math.round((graded / total) * 100));
}

/**
 * Memformat nilai.
 */
export function formatTeacherScore(score) {
    if (score === null || score === undefined || score === '') {
        return '-';
    }

    const value = Number(score);

    if (!Number.isFinite(value)) return '-';

    return Number.isInteger(value)
        ? String(value)
        : value.toFixed(2);
}

/**
 * Memformat tanggal hasil ujian.
 */
export function formatTeacherDate(dateValue) {
    if (!dateValue) return '-';

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return '-';

    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Jakarta'
    }).format(date);
}
