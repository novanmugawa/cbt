
/**
 * CBT ASTS - Exam Submit
 * SMK Muhammadiyah 3 Wates
 *
 * Mengumpulkan seluruh jawaban peserta.
 * Penilaian pilihan ganda dilakukan di server.
 * Jawaban esai menunggu koreksi guru.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { authenticateRequest } from '../_shared/auth.ts';
import { handleCors, getCorsHeaders } from '../_shared/cors.ts';

interface SubmittedAnswer {
    questionId: string;
    selectedOptionId?: string | null;
    answerText?: string | null;
}

interface SubmitRequest {
    sessionId: string;
    answers: SubmittedAnswer[];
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
        // 1. Autentikasi peserta.
        const auth = await authenticateRequest(req);

        if (!auth.success || !auth.user) {
            return respond({
                success: false,
                message: auth.error || 'Silakan login terlebih dahulu.'
            }, auth.status || 401, origin);
        }

        if (auth.user.role !== 'student') {
            return respond({
                success: false,
                message: 'Hanya peserta yang dapat mengumpulkan jawaban.'
            }, 403, origin);
        }

        // 2. Validasi payload.
        const input = await req.json() as SubmitRequest;

        if (!input || !isUuid(input.sessionId)) {
            return respond({
                success: false,
                message: 'ID sesi tidak valid.'
            }, 422, origin);
        }

        if (!Array.isArray(input.answers)) {
            return respond({
                success: false,
                message: 'Format jawaban tidak valid.'
            }, 422, origin);
        }

        if (input.answers.length > 500) {
            return respond({
                success: false,
                message: 'Jumlah jawaban melebihi batas.'
            }, 422, origin);
        }

        const db = getAdminClient();

        // 3. Identifikasi peserta.
        const { data: student, error: studentError } = await db
            .from('students')
            .select('id, is_active')
            .eq('profile_id', auth.user.id)
            .maybeSingle();

        if (studentError) throw studentError;

        if (!student || student.is_active === false) {
            return respond({
                success: false,
                message: 'Akun peserta tidak aktif.'
            }, 403, origin);
        }

        // 4. Ambil sesi dan pastikan milik peserta.
        const { data: session, error: sessionError } = await db
            .from('exam_sessions')
            .select(`
                id,
                exam_id,
                student_id,
                started_at,
                ends_at,
                status
            `)
            .eq('id', input.sessionId)
            .eq('student_id', student.id)
            .maybeSingle();

        if (sessionError) throw sessionError;

        if (!session) {
            return respond({
                success: false,
                message: 'Sesi ujian tidak ditemukan.'
            }, 404, origin);
        }

        if (session.status !== 'in_progress') {
            return respond({
                success: false,
                message: 'Sesi ujian sudah tidak aktif atau telah dikumpulkan.',
                sessionStatus: session.status
            }, 409, origin);
        }

        // 5. Periksa batas waktu dari server.
        const now = new Date();
        const deadline = new Date(session.ends_at);

        if (
            !Number.isFinite(deadline.getTime()) ||
            now.getTime() >= deadline.getTime()
        ) {
            await db
                .from('exam_sessions')
                .update({ status: 'expired' })
                .eq('id', session.id)
                .eq('status', 'in_progress');

            return respond({
                success: false,
                expired: true,
                message: 'Waktu ujian telah habis. Pengumpulan jawaban ditolak.',
                sessionStatus: 'expired'
            }, 409, origin);
        }

        // 6. Ambil daftar soal yang memang diberikan kepada sesi ini.
        const { data: questionOrders, error: orderError } = await db
            .from('exam_question_orders')
            .select('question_id, sort_order')
            .eq('session_id', session.id)
            .order('sort_order', { ascending: true });

        if (orderError) throw orderError;

        if (!questionOrders || questionOrders.length === 0) {
            return respond({
                success: false,
                message: 'Daftar soal sesi tidak ditemukan.'
            }, 422, origin);
        }

        const allowedQuestionIds = new Set(
            questionOrders.map(row => row.question_id)
        );

        // 7. Periksa jawaban ganda dan ID soal.
        const submittedQuestionIds = new Set<string>();

        for (const answer of input.answers) {
            if (
                !answer ||
                !isUuid(answer.questionId) ||
                !allowedQuestionIds.has(answer.questionId)
            ) {
                return respond({
                    success: false,
                    message: 'Terdapat jawaban dengan ID soal yang tidak valid.'
                }, 422, origin);
            }

            if (submittedQuestionIds.has(answer.questionId)) {
                return respond({
                    success: false,
                    message: 'Terdapat jawaban ganda untuk satu soal.'
                }, 422, origin);
            }

            submittedQuestionIds.add(answer.questionId);

            if (
                answer.selectedOptionId != null &&
                !isUuid(answer.selectedOptionId)
            ) {
                return respond({
                    success: false,
                    message: 'ID pilihan jawaban tidak valid.'
                }, 422, origin);
            }

            if (
                answer.answerText != null &&
                (
                    typeof answer.answerText !== 'string' ||
                    answer.answerText.length > 20000
                )
            ) {
                return respond({
                    success: false,
                    message: 'Jawaban esai terlalu panjang atau tidak valid.'
                }, 422, origin);
            }
        }

        // 8. Ambil soal dan kunci jawaban hanya di server.
        const questionIds = questionOrders.map(
            row => row.question_id
        );

        const { data: questions, error: questionError } = await db
            .from('questions')
            .select(`
                id,
                question_type,
                points,
                question_options (
                    id,
                    is_correct
                )
            `)
            .in('id', questionIds)
            .eq('exam_id', session.exam_id);

        if (questionError) throw questionError;

        if (!questions || questions.length !== questionIds.length) {
            return respond({
                success: false,
                message: 'Data soal sesi tidak lengkap. Hubungi administrator.'
            }, 422, origin);
        }

        const questionMap = new Map(
            questions.map(question => [question.id, question])
        );

        const answerMap = new Map(
            input.answers.map(answer => [answer.questionId, answer])
        );

        // 9. Validasi seluruh pilihan dan siapkan data jawaban.
        const answerRows: Record<string, unknown>[] = [];

        let totalMcqScore = 0;
        let totalMcqCorrect = 0;
        let totalEssayQuestions = 0;
        let totalAnswered = 0;

        for (const order of questionOrders) {
            const question = questionMap.get(order.question_id);

            if (!question) {
                throw new Error('Soal sesi tidak ditemukan.');
            }

            const answer = answerMap.get(question.id);

            const questionType = String(question.question_type);
            const points = Math.max(0, Number(question.points) || 0);

            if (questionType === 'mcq') {
                const selectedOptionId = answer?.selectedOptionId || null;

                let isCorrect = false;

                if (selectedOptionId) {
                    const selectedOption = (
                        question.question_options || []
                    ).find(option => option.id === selectedOptionId);

                    if (!selectedOption) {
                        return respond({
                            success: false,
                            message: 'Pilihan jawaban tidak sesuai dengan soal.'
                        }, 422, origin);
                    }

                    isCorrect = selectedOption.is_correct === true;

                    if (isCorrect) {
                        totalMcqScore += points;
                        totalMcqCorrect++;
                    }

                    totalAnswered++;
                }

                answerRows.push({
                    session_id: session.id,
                    question_id: question.id,
                    selected_option_id: selectedOptionId,
                    answer_text: null,
                    is_correct: selectedOptionId ? isCorrect : null,
                    points_awarded: selectedOptionId && isCorrect
                        ? points
                        : 0
                });

            } else if (questionType === 'essay') {
                const answerText = String(answer?.answerText || '').trim();

                if (answerText.length > 0) {
                    totalAnswered++;
                }

                totalEssayQuestions++;

                answerRows.push({
                    session_id: session.id,
                    question_id: question.id,
                    selected_option_id: null,
                    answer_text: answerText || null,
                    is_correct: null,
                    points_awarded: 0
                });

            } else {
                throw new Error(
                    `Jenis soal tidak didukung: ${questionType}`
                );
            }
        }

        // 10. Simpan seluruh jawaban.
        // Pastikan constraint unik (session_id, question_id) tersedia.
        const { error: saveAnswersError } = await db
            .from('exam_answers')
            .upsert(answerRows, {
                onConflict: 'session_id,question_id'
            });

        if (saveAnswersError) throw saveAnswersError;

        // 11. Tandai sesi telah dikumpulkan.
        const { data: updatedSession, error: updateSessionError } = await db
            .from('exam_sessions')
            .update({
                status: 'submitted',
                submitted_at: now.toISOString()
            })
            .eq('id', session.id)
            .eq('student_id', student.id)
            .eq('status', 'in_progress')
            .select('id, status, submitted_at')
            .maybeSingle();

        if (updateSessionError) throw updateSessionError;

        if (!updatedSession) {
            return respond({
                success: false,
                message: 'Status sesi berubah. Silakan hubungi petugas ujian.'
            }, 409, origin);
        }

        // 12. Respons tanpa membuka kunci jawaban.
        return respond({
            success: true,
            message: 'Jawaban berhasil dikumpulkan.',
            session: {
                id: updatedSession.id,
                status: updatedSession.status,
                submitted_at: updatedSession.submitted_at
            },
            summary: {
                total_questions: questionOrders.length,
                total_answered: totalAnswered,
                total_unanswered: questionOrders.length - totalAnswered,
                total_mcq_correct: totalMcqCorrect,
                total_mcq_score: totalMcqScore,
                total_essay_questions: totalEssayQuestions,
                essay_status: totalEssayQuestions > 0
                    ? 'waiting_for_grading'
                    : 'not_applicable'
            },
            serverTime: now.toISOString()
        }, 200, origin);

    } catch (error) {
        console.error('[EXAM SUBMIT ERROR]', error);

        return respond({
            success: false,
            message: 'Pengumpulan jawaban gagal. Silakan hubungi petugas ujian.'
        }, 500, origin);
    }
});
