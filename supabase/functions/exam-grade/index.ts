
/**
 * CBT ASTS - Exam Grade
 * SMK Muhammadiyah 3 Wates
 *
 * Koreksi jawaban esai oleh guru.
 * Admin dapat melakukan koreksi sesuai kewenangannya.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { authenticateRequest } from '../_shared/auth.ts';
import { handleCors, getCorsHeaders } from '../_shared/cors.ts';

interface GradeRequest {
    answerId: string;
    score: number;
    feedback?: string;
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

function isUuid(value: unknown): value is string {
    return typeof value === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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
        // 1. Autentikasi petugas.
        const auth = await authenticateRequest(req);

        if (!auth.success || !auth.user) {
            return respond({
                success: false,
                message: auth.error || 'Silakan login terlebih dahulu.'
            }, auth.status || 401, origin);
        }

        const role = auth.user.role;

        if (!['admin', 'teacher'].includes(role)) {
            return respond({
                success: false,
                message: 'Anda tidak memiliki akses koreksi esai.'
            }, 403, origin);
        }

        // 2. Validasi input.
        const input = await req.json() as GradeRequest;

        if (!input || !isUuid(input.answerId)) {
            return respond({
                success: false,
                message: 'ID jawaban tidak valid.'
            }, 422, origin);
        }

        if (
            typeof input.score !== 'number' ||
            !Number.isFinite(input.score) ||
            input.score < 0
        ) {
            return respond({
                success: false,
                message: 'Nilai harus berupa angka nol atau lebih.'
            }, 422, origin);
        }

        const feedback = String(input.feedback || '').trim();

        if (feedback.length > 3000) {
            return respond({
                success: false,
                message: 'Catatan koreksi maksimal 3000 karakter.'
            }, 422, origin);
        }

        const db = getAdminClient();

        // 3. Ambil jawaban peserta.
        const { data: answer, error: answerError } = await db
            .from('exam_answers')
            .select(`
                id,
                session_id,
                question_id,
                answer_text,
                points_awarded
            `)
            .eq('id', input.answerId)
            .maybeSingle();

        if (answerError) throw answerError;

        if (!answer) {
            return respond({
                success: false,
                message: 'Jawaban peserta tidak ditemukan.'
            }, 404, origin);
        }

        // 4. Ambil sesi ujian.
        const { data: session, error: sessionError } = await db
            .from('exam_sessions')
            .select(`
                id,
                exam_id,
                student_id,
                status
            `)
            .eq('id', answer.session_id)
            .maybeSingle();

        if (sessionError) throw sessionError;

        if (!session) {
            return respond({
                success: false,
                message: 'Sesi ujian tidak ditemukan.'
            }, 404, origin);
        }

        if (!['submitted', 'expired'].includes(session.status)) {
            return respond({
                success: false,
                message: 'Jawaban hanya dapat dikoreksi setelah ujian selesai.'
            }, 409, origin);
        }

        // 5. Ambil informasi ujian dan mata pelajaran.
        const { data: exam, error: examError } = await db
            .from('exams')
            .select('id, subject_id, title')
            .eq('id', session.exam_id)
            .maybeSingle();

        if (examError) throw examError;

        if (!exam) {
            return respond({
                success: false,
                message: 'Data ujian tidak ditemukan.'
            }, 404, origin);
        }

        // 6. Periksa kewenangan guru.
        // Admin dapat mengoreksi seluruh ujian.
        // Guru hanya dapat mengoreksi mapel yang ditugaskan.
        if (role === 'teacher') {
            const { data: teachingAssignment, error: teachingError } =
                await db
                    .from('teacher_subjects')
                    .select('id')
                    .eq('teacher_id', auth.user.id)
                    .eq('subject_id', exam.subject_id)
                    .maybeSingle();

            if (teachingError) throw teachingError;

            if (!teachingAssignment) {
                return respond({
                    success: false,
                    message: 'Anda tidak memiliki kewenangan mengoreksi ujian ini.'
                }, 403, origin);
            }
        }

        // 7. Pastikan soal benar-benar esai.
        const { data: question, error: questionError } = await db
            .from('questions')
            .select(`
                id,
                question_type,
                points,
                essay_rubric
            `)
            .eq('id', answer.question_id)
            .eq('exam_id', session.exam_id)
            .maybeSingle();

        if (questionError) throw questionError;

        if (!question || question.question_type !== 'essay') {
            return respond({
                success: false,
                message: 'Jawaban ini bukan jawaban esai.'
            }, 422, origin);
        }

        // 8. Validasi skor.
        const maximumScore = Number(question.points);

        if (
            !Number.isFinite(maximumScore) ||
            maximumScore < 0 ||
            input.score > maximumScore
        ) {
            return respond({
                success: false,
                message: `Nilai harus berada pada rentang 0 sampai ${maximumScore}.`,
                maximumScore
            }, 422, origin);
        }

        if (!answer.answer_text || !answer.answer_text.trim()) {
            return respond({
                success: false,
                message: 'Peserta belum mengisi jawaban esai ini.'
            }, 422, origin);
        }

        // 9. Simpan hasil koreksi.
        // Kolom graded_by, graded_at, teacher_feedback,
        // dan is_graded perlu tersedia di migration.
        const gradedAt = new Date().toISOString();

        const { data: updatedAnswer, error: updateError } = await db
            .from('exam_answers')
            .update({
                points_awarded: input.score,
                teacher_feedback: feedback || null,
                graded_by: auth.user.id,
                graded_at: gradedAt,
                is_graded: true
            })
            .eq('id', answer.id)
            .select(`
                id,
                points_awarded,
                teacher_feedback,
                graded_by,
                graded_at,
                is_graded
            `)
            .single();

        if (updateError) throw updateError;

        // 10. Respons hasil koreksi.
        return respond({
            success: true,
            message: 'Koreksi esai berhasil disimpan.',
            grading: {
                answer_id: updatedAnswer.id,
                score: updatedAnswer.points_awarded,
                maximum_score: maximumScore,
                feedback: updatedAnswer.teacher_feedback,
                graded_at: updatedAnswer.graded_at,
                is_graded: updatedAnswer.is_graded
            }
        }, 200, origin);

    } catch (error) {
        console.error('[EXAM GRADE ERROR]', error);

        return respond({
            success: false,
            message: 'Gagal menyimpan koreksi esai.'
        }, 500, origin);
    }
});
