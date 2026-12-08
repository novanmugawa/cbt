
import { supabase } from './supabase.js';

/**
 * TEACHER SERVICE
 * Layanan data khusus Guru untuk CBT ASTS.
 *
 * Seluruh operasi sensitif dilakukan melalui Supabase Edge Functions.
 * Jangan menyimpan SUPABASE_SERVICE_ROLE_KEY di frontend.
 */

const FUNCTIONS = {
    dashboard: 'teacher-dashboard-data',
    exams: 'teacher-list-exams',
    pendingEssays: 'teacher-list-pending-essays',
    gradeEssay: 'teacher-grade-essay',
    results: 'teacher-list-results',
    scoreSummary: 'teacher-score-summary'
};

/**
 * Memanggil Supabase Edge Function.
 */
async function callTeacherFunction(functionName, payload = {}) {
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

    return data;
}

/**
 * Mengambil data dashboard guru.
 */
export async function getTeacherDashboard() {
    const data = await callTeacherFunction(FUNCTIONS.dashboard);

    return {
        profile: data.profile || null,
        statistics: data.statistics || data.stats || {},
        assignedExams: data.assignedExams || data.exams || [],
        pendingEssays: data.pendingEssays || [],
        recentResults: data.recentResults || [],
        activities: data.activities || []
    };
}

/**
 * Mengambil daftar mata pelajaran yang diampu guru.
 */
export async function getMyTeachingSubjects() {
    const data = await callTeacherFunction(FUNCTIONS.dashboard, {
        section: 'subjects'
    });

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
    const data = await callTeacherFunction(FUNCTIONS.exams, {
        subjectId: filters.subjectId || null,
        classId: filters.classId || null,
        status: filters.status || null,
        search: filters.search?.trim() || null
    });

    return data.exams || [];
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
    const data = await callTeacherFunction(FUNCTIONS.pendingEssays, {
        examId: filters.examId || null,
        classId: filters.classId || null,
        status: filters.status || 'pending',
        search: filters.search?.trim() || null
    });

    return (data.essays || []).map(item => ({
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

    const data = await callTeacherFunction(
        FUNCTIONS.pendingEssays,
        { answerId }
    );

    return data.essay || data.data || null;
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

    if (feedback && String(feedback).length > 5000) {
        throw new Error('Catatan koreksi maksimal 5.000 karakter.');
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

    const data = await callTeacherFunction(FUNCTIONS.gradeEssay, {
        answerId,
        score: validatedScore,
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
    const data = await callTeacherFunction(FUNCTIONS.results, {
        examId: filters.examId || null,
        classId: filters.classId || null,
        subjectId: filters.subjectId || null,
        status: filters.status || null,
        search: filters.search?.trim() || null,
        page: Math.max(1, Number(filters.page || 1)),
        limit: Math.min(100, Math.max(1, Number(filters.limit || 50)))
    });

    return {
        results: (data.results || []).map(item => ({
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

        pagination: data.pagination || {
            page: 1,
            limit: 50,
            total: (data.results || []).length,
            totalPages: 1
        }
    };
}

/**
 * Mengambil ringkasan nilai untuk analisis guru.
 */
export async function getTeacherScoreSummary(filters = {}) {
    const data = await callTeacherFunction(FUNCTIONS.scoreSummary, {
        examId: filters.examId || null,
        classId: filters.classId || null,
        subjectId: filters.subjectId || null
    });

    return {
        totalParticipants: Number(data.totalParticipants || 0),
        totalSubmitted: Number(data.totalSubmitted || 0),
        totalGraded: Number(data.totalGraded || 0),
        pendingGrading: Number(data.pendingGrading || 0),

        averageScore: Number(data.averageScore || 0),
        highestScore: Number(data.highestScore || 0),
        lowestScore: Number(data.lowestScore || 0),

        passed: Number(data.passed || 0),
        notPassed: Number(data.notPassed || 0),

        passingGrade: Number(data.passingGrade || 75),
        distribution: data.distribution || [],
        classSummary: data.classSummary || []
    };
}

/**
 * Mengambil daftar kelas yang memiliki peserta pada ujian guru.
 */
export async function getTeacherExamClasses(examId = null) {
    const data = await callTeacherFunction(FUNCTIONS.exams, {
        examId,
        includeClasses: true
    });

    return data.classes || [];
}

/**
 * Mengambil statistik koreksi esai.
 */
export async function getEssayGradingStatistics(examId = null) {
    const data = await callTeacherFunction(
        FUNCTIONS.pendingEssays,
        {
            examId,
            includeStatistics: true,
            status: 'all'
        }
    );

    return {
        total: Number(data.statistics?.total || 0),
        pending: Number(data.statistics?.pending || 0),
        graded: Number(data.statistics?.graded || 0),
        progress: Number(data.statistics?.progress || 0)
    };
}

/**
 * Mengambil riwayat aktivitas guru.
 */
export async function getTeacherActivities(limit = 20) {
    const data = await callTeacherFunction(FUNCTIONS.dashboard, {
        section: 'activities',
        limit: Math.min(100, Math.max(1, Number(limit)))
    });

    return data.activities || [];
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
