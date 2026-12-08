
import { getSupabase } from './supabase.js';

/**
 * Question Service
 * Mengelola pengambilan data bank soal CBT ASTS.
 *
 * Jenis soal database:
 * - mcq  : Pilihan ganda
 * - essay: Esai
 *
 * PENTING:
 * Service frontend ini tidak mengambil kolom is_correct.
 * Kunci jawaban hanya boleh diakses melalui proses backend
 * yang memverifikasi hak akses petugas.
 */

const QUESTION_TABLE = 'questions';
const OPTION_TABLE = 'question_options';

/**
 * Mengambil daftar soal berdasarkan mata pelajaran.
 */
export async function getQuestionsBySubject(
    subjectId,
    {
        questionType = null,
        search = '',
        page = 1,
        limit = 20
    } = {}
) {
    if (!subjectId) {
        throw new Error('Mata pelajaran wajib dipilih.');
    }

    const supabase = getSupabase();

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(
        100,
        Math.max(1, Number(limit) || 20)
    );

    const from = (safePage - 1) * safeLimit;
    const to = from + safeLimit - 1;

    let query = supabase
        .from(QUESTION_TABLE)
        .select(`
            id,
            subject_id,
            question_type,
            question_text,
            question_media,
            points,
            essay_rubric,
            is_active,
            created_at,
            updated_at
        `, { count: 'exact' })
        .eq('subject_id', subjectId);

    if (questionType) {
        if (!['mcq', 'essay'].includes(questionType)) {
            throw new Error('Jenis soal tidak valid.');
        }

        query = query.eq('question_type', questionType);
    }

    if (search.trim()) {
        query = query.ilike(
            'question_text',
            `%${search.trim()}%`
        );
    }

    const { data, error, count } = await query
        .order('created_at', { ascending: false })
        .range(from, to);

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil bank soal.'
        );
    }

    return {
        questions: data || [],
        total: count || 0,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil((count || 0) / safeLimit)
    };
}

/**
 * Mengambil detail satu soal.
 *
 * Pilihan jawaban ditampilkan tanpa kunci jawaban.
 */
export async function getQuestionById(questionId) {
    if (!questionId) {
        throw new Error('ID soal wajib diisi.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(QUESTION_TABLE)
        .select(`
            id,
            subject_id,
            question_type,
            question_text,
            question_media,
            points,
            essay_rubric,
            is_active,
            question_options (
                id,
                option_label,
                option_text,
                option_media,
                sort_order
            )
        `)
        .eq('id', questionId)
        .single();

    if (error) {
        throw new Error(
            error.message || 'Soal tidak ditemukan.'
        );
    }

    if (data.question_options) {
        data.question_options.sort(
            (a, b) => a.sort_order - b.sort_order
        );
    }

    return data;
}

/**
 * Mengambil daftar soal pilihan ganda.
 */
export async function getMultipleChoiceQuestions(
    subjectId,
    options = {}
) {
    return getQuestionsBySubject(subjectId, {
        ...options,
        questionType: 'mcq'
    });
}

/**
 * Mengambil daftar soal esai.
 */
export async function getEssayQuestions(
    subjectId,
    options = {}
) {
    return getQuestionsBySubject(subjectId, {
        ...options,
        questionType: 'essay'
    });
}

/**
 * Menghitung jumlah soal berdasarkan mata pelajaran.
 */
export async function countQuestionsBySubject(subjectId) {
    if (!subjectId) {
        throw new Error('Mata pelajaran wajib dipilih.');
    }

    const supabase = getSupabase();

    const { count, error } = await supabase
        .from(QUESTION_TABLE)
        .select('id', {
            count: 'exact',
            head: true
        })
        .eq('subject_id', subjectId)
        .eq('is_active', true);

    if (error) {
        throw new Error(
            error.message || 'Gagal menghitung jumlah soal.'
        );
    }

    return count || 0;
}

/**
 * Menghitung soal pilihan ganda dan esai.
 */
export async function getQuestionStatistics(subjectId) {
    if (!subjectId) {
        throw new Error('Mata pelajaran wajib dipilih.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(QUESTION_TABLE)
        .select('question_type')
        .eq('subject_id', subjectId)
        .eq('is_active', true);

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil statistik soal.'
        );
    }

    const statistics = {
        total: data.length,
        mcq: 0,
        essay: 0
    };

    for (const question of data) {
        if (question.question_type === 'mcq') {
            statistics.mcq++;
        }

        if (question.question_type === 'essay') {
            statistics.essay++;
        }
    }

    return statistics;
}

/**
 * Mengambil daftar pilihan jawaban sebuah soal.
 * Tidak menyertakan is_correct.
 */
export async function getQuestionOptions(questionId) {
    if (!questionId) {
        throw new Error('ID soal wajib diisi.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(OPTION_TABLE)
        .select(`
            id,
            question_id,
            option_label,
            option_text,
            option_media,
            sort_order
        `)
        .eq('question_id', questionId)
        .order('sort_order', { ascending: true });

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil pilihan jawaban.'
        );
    }

    return data || [];
}

/**
 * Memeriksa apakah soal masih aktif.
 */
export async function isQuestionActive(questionId) {
    if (!questionId) {
        return false;
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
        .from(QUESTION_TABLE)
        .select('is_active')
        .eq('id', questionId)
        .maybeSingle();

    if (error || !data) {
        return false;
    }

    return Boolean(data.is_active);
}
