
/**
 * CBT ASTS - Exam Start
 * SMK Muhammadiyah 3 Wates
 *
 * Membuat sesi ujian dan mengacak soal serta pilihan jawaban.
 * Kunci jawaban tidak pernah dikirim ke browser peserta.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { authenticateRequest } from '../_shared/auth.ts';
import { handleCors, getCorsHeaders } from '../_shared/cors.ts';

interface StartExamRequest {
    examId: string;
    token?: string;
}

function jsonResponse(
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

/**
 * Fisher-Yates shuffle menggunakan Web Crypto.
 */
function secureShuffle<T>(items: T[]): T[] {
    const result = [...items];

    for (let i = result.length - 1; i > 0; i--) {
        const random = new Uint32Array(1);
        const max = 0x100000000;
        const limit = max - (max % (i + 1));

        let value: number;

        do {
            crypto.getRandomValues(random);
            value = random[0];
        } while (value >= limit);

        const j = value % (i + 1);

        [result[i], result[j]] = [result[j], result[i]];
    }

    return result;
}

function getExamWindow(exam: Record<string, unknown>) {
    const start = new Date(String(exam.start_time || '')).getTime();
    const end = new Date(String(exam.end_time || '')).getTime();

    return {
        start,
        end,
        valid: Number.isFinite(start) &&
            Number.isFinite(end) &&
            end > start
    };
}

Deno.serve(async (req: Request) => {
    const origin = req.headers.get('origin');

    const corsResponse = handleCors(req);
    if (corsResponse) return corsResponse;

    if (req.method !== 'POST') {
        return jsonResponse({
            success: false,
            message: 'Metode HTTP tidak diizinkan.'
        }, 405, origin);
    }

    let createdSessionId: string | null = null;

    try {
        // 1. Verifikasi peserta.
        const auth = await authenticateRequest(req);

        if (!auth.success || !auth.user) {
            return jsonResponse({
                success: false,
                message: auth.error || 'Silakan login terlebih dahulu.'
            }, auth.status || 401, origin);
        }

        if (auth.user.role !== 'student') {
            return jsonResponse({
                success: false,
                message: 'Hanya peserta yang dapat memulai ujian.'
            }, 403, origin);
        }

        // 2. Validasi input.
        const input = await req.json() as StartExamRequest;

        if (
            !input ||
            typeof input.examId !== 'string' ||
            !/^[0-9a-f-]{36}$/i.test(input.examId)
        ) {
            return jsonResponse({
                success: false,
                message: 'ID ujian tidak valid.'
            }, 422, origin);
        }

        const db = getAdminClient();

        // 3. Cari data siswa.
        const { data: student, error: studentError } = await db
            .from('students')
            .select('id, nis, class_id, is_active')
            .eq('profile_id', auth.user.id)
            .maybeSingle();

        if (studentError) throw studentError;

        if (!student || student.is_active === false) {
            return jsonResponse({
                success: false,
                message: 'Data peserta tidak ditemukan atau tidak aktif.'
            }, 403, origin);
        }

        // 4. Ambil data ujian.
        const { data: exam, error: examError } = await db
            .from('exams')
            .select('*')
            .eq('id', input.examId)
            .maybeSingle();

        if (examError) throw examError;

        if (!exam || exam.is_active === false) {
            return jsonResponse({
                success: false,
                message: 'Ujian tidak ditemukan atau tidak aktif.'
            }, 404, origin);
        }

        // 5. Periksa jadwal menggunakan waktu server.
        const now = Date.now();
        const window = getExamWindow(exam);

        if (!window.valid) {
            return jsonResponse({
                success: false,
                message: 'Jadwal ujian belum dikonfigurasi dengan benar.'
            }, 422, origin);
        }

        if (now < window.start) {
            return jsonResponse({
                success: false,
                message: 'Ujian belum dimulai.'
            }, 403, origin);
        }

        if (now >= window.end) {
            return jsonResponse({
                success: false,
                message: 'Waktu pelaksanaan ujian telah berakhir.'
            }, 403, origin);
        }

        // 6. Periksa penugasan peserta.
        // Skema ini mengasumsikan exam_assignments memiliki
        // kolom exam_id dan student_id.
        const { data: assignment, error: assignmentError } = await db
            .from('exam_assignments')
            .select('id')
            .eq('exam_id', input.examId)
            .eq('student_id', student.id)
            .maybeSingle();

        if (assignmentError) throw assignmentError;

        if (!assignment) {
            return jsonResponse({
                success: false,
                message: 'Anda tidak terdaftar sebagai peserta ujian ini.'
            }, 403, origin);
        }

        // 7. Periksa token ujian jika diwajibkan.
        if (exam.require_token === true) {
            const expectedToken = String(exam.exam_token || '');
            const providedToken = String(input.token || '');

            if (
                !expectedToken ||
                !providedToken ||
                expectedToken !== providedToken
            ) {
                return jsonResponse({
                    success: false,
                    message: 'Token ujian salah.'
                }, 403, origin);
            }
        }

        // 8. Periksa sesi sebelumnya.
        const { data: previousSessions, error: sessionError } = await db
            .from('exam_sessions')
            .select('*')
            .eq('exam_id', input.examId)
            .eq('student_id', student.id)
            .order('created_at', { ascending: false })
            .limit(1);

        if (sessionError) throw sessionError;

        const previousSession = previousSessions?.[0];

        if (previousSession) {
            if (
                previousSession.status === 'in_progress' ||
                previousSession.status === 'submitted'
            ) {
                return jsonResponse({
                    success: false,
                    message: 'Anda sudah memiliki sesi ujian untuk ujian ini.',
                    existingSessionId: previousSession.id,
                    sessionStatus: previousSession.status
                }, 409, origin);
            }

            return jsonResponse({
                success: false,
                message: 'Kesempatan mengikuti ujian ini telah digunakan.',
                sessionStatus: previousSession.status
            }, 409, origin);
        }

        // 9. Ambil bank soal ujian.
        // Skema ini mengasumsikan questions memiliki exam_id.
        const { data: questions, error: questionError } = await db
            .from('questions')
            .select(`
                id,
                question_type,
                question_text,
                question_media,
                points,
                essay_rubric,
                question_options (
                    id,
                    option_label,
                    option_text,
                    option_media,
                    sort_order
                )
            `)
            .eq('exam_id', input.examId)
            .eq('is_active', true);

        if (questionError) throw questionError;

        if (!questions || questions.length === 0) {
            return jsonResponse({
                success: false,
                message: 'Belum ada soal aktif pada ujian ini.'
            }, 422, origin);
        }

        // 10. Acak urutan soal.
        const randomizedQuestions = exam.randomize_questions === false
            ? [...questions]
            : secureShuffle(questions);

        // 11. Tentukan durasi dan batas waktu.
        const durationMinutes = Number(exam.duration_minutes || 0);

        if (
            !Number.isInteger(durationMinutes) ||
            durationMinutes < 1 ||
            durationMinutes > 600
        ) {
            return jsonResponse({
                success: false,
                message: 'Durasi ujian tidak valid.'
            }, 422, origin);
        }

        const startedAt = new Date(now);
        const scheduledEnd = window.end;
        const durationEnd = now + durationMinutes * 60 * 1000;
        const endsAt = new Date(
            Math.min(durationEnd, scheduledEnd)
        );

        // 12. Buat sesi ujian.
        const { data: session, error: createSessionError } = await db
            .from('exam_sessions')
            .insert({
                exam_id: input.examId,
                student_id: student.id,
                started_at: startedAt.toISOString(),
                ends_at: endsAt.toISOString(),
                status: 'in_progress',
                total_questions: randomizedQuestions.length,
                violation_count: 0
            })
            .select('id, started_at, ends_at, status')
            .single();

        if (createSessionError) throw createSessionError;

        createdSessionId = session.id;

        // 13. Simpan urutan soal.
        const questionOrderRows = randomizedQuestions.map(
            (question, index) => ({
                session_id: session.id,
                question_id: question.id,
                sort_order: index + 1
            })
        );

        const { error: questionOrderError } = await db
            .from('exam_question_orders')
            .insert(questionOrderRows);

        if (questionOrderError) throw questionOrderError;

        // 14. Acak dan simpan urutan pilihan jawaban.
        const optionOrderRows: Record<string, unknown>[] = [];

        const responseQuestions = randomizedQuestions.map(
            (question, index) => {
                const originalOptions = question.question_options || [];

                const randomizedOptions =
                    exam.randomize_options === false
                        ? [...originalOptions]
                        : secureShuffle(originalOptions);

                randomizedOptions.forEach((option, optionIndex) => {
                    optionOrderRows.push({
                        session_id: session.id,
                        question_id: question.id,
                        option_id: option.id,
                        sort_order: optionIndex + 1
                    });
                });

                return {
                    id: question.id,
                    number: index + 1,
                    question_type: question.question_type,
                    question_text: question.question_text,
                    question_media: question.question_media,
                    points: question.points,
                    options: randomizedOptions.map(option => ({
                        id: option.id,
                        option_label: option.option_label,
                        option_text: option.option_text,
                        option_media: option.option_media
                    }))
                };
            }
        );

        if (optionOrderRows.length > 0) {
            const { error: optionOrderError } = await db
                .from('exam_option_orders')
                .insert(optionOrderRows);

            if (optionOrderError) throw optionOrderError;
        }

        // 15. Respons untuk browser.
        return jsonResponse({
            success: true,
            message: 'Sesi ujian berhasil dimulai.',
            session: {
                id: session.id,
                exam_id: input.examId,
                started_at: session.started_at,
                ends_at: session.ends_at,
                status: session.status,
                total_questions: randomizedQuestions.length
            },
            exam: {
                id: exam.id,
                title: exam.title,
                duration_minutes: durationMinutes
            },
            questions: responseQuestions
        }, 200, origin);

    } catch (error) {
        console.error('[EXAM START ERROR]', error);

        // Bersihkan sesi yang baru dibuat jika penyimpanan
        // urutan soal atau opsi gagal.
        if (createdSessionId) {
            try {
                const db = getAdminClient();

                await db
                    .from('exam_option_orders')
                    .delete()
                    .eq('session_id', createdSessionId);

                await db
                    .from('exam_question_orders')
                    .delete()
                    .eq('session_id', createdSessionId);

                await db
                    .from('exam_sessions')
                    .delete()
                    .eq('id', createdSessionId);
            } catch (cleanupError) {
                console.error('Session cleanup error:', cleanupError);
            }
        }

        return jsonResponse({
            success: false,
            message: 'Gagal memulai ujian. Silakan coba kembali.'
        }, 500, origin);
    }
});
