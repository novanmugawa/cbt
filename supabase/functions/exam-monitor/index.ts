
/**
 * CBT ASTS - Exam Monitor
 * SMK Muhammadiyah 3 Wates
 *
 * Monitoring peserta ujian untuk admin dan proktor.
 * Tidak mengirim kunci jawaban kepada dashboard.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { authenticateRequest } from '../_shared/auth.ts';
import { handleCors, getCorsHeaders } from '../_shared/cors.ts';

interface MonitorRequest {
    examId?: string;
    status?: string;
    search?: string;
    limit?: number;
}

const ALLOWED_STATUSES = [
    'all',
    'in_progress',
    'submitted',
    'expired',
    'not_started'
];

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

function getConnectionStatus(
    heartbeat: string | null,
    now: number
): 'online' | 'offline' {
    if (!heartbeat) return 'offline';

    const lastSeen = new Date(heartbeat).getTime();

    if (!Number.isFinite(lastSeen)) return 'offline';

    return now - lastSeen <= 60_000
        ? 'online'
        : 'offline';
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

        if (!['admin', 'proctor'].includes(auth.user.role)) {
            return respond({
                success: false,
                message: 'Anda tidak memiliki akses monitoring peserta.'
            }, 403, origin);
        }

        // 2. Validasi parameter.
        const input = await req.json() as MonitorRequest;

        if (
            input.examId !== undefined &&
            !isUuid(input.examId)
        ) {
            return respond({
                success: false,
                message: 'ID ujian tidak valid.'
            }, 422, origin);
        }

        const requestedStatus = input.status || 'all';

        if (!ALLOWED_STATUSES.includes(requestedStatus)) {
            return respond({
                success: false,
                message: 'Filter status tidak valid.'
            }, 422, origin);
        }

        const limit = Math.min(
            Math.max(Number(input.limit) || 300, 1),
            500
        );

        const search = String(input.search || '')
            .trim()
            .slice(0, 80)
            .toLowerCase();

        const db = getAdminClient();
        const now = Date.now();

        // 3. Ambil daftar sesi.
        let sessionQuery = db
            .from('exam_sessions')
            .select(`
                id,
                exam_id,
                student_id,
                started_at,
                ends_at,
                submitted_at,
                status,
                last_heartbeat_at,
                last_seen,
                total_questions,
                violation_count,
                created_at
            `)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (input.examId) {
            sessionQuery = sessionQuery.eq('exam_id', input.examId);
        }

        if (requestedStatus !== 'all' &&
            requestedStatus !== 'not_started') {
            sessionQuery = sessionQuery.eq('status', requestedStatus);
        }

        const { data: sessions, error: sessionError } =
            await sessionQuery;

        if (sessionError) throw sessionError;

        const sessionList = sessions || [];

        // 4. Jika belum ada sesi, kirim hasil kosong.
        if (sessionList.length === 0) {
            return respond({
                success: true,
                message: 'Belum ada data sesi ujian.',
                summary: {
                    total: 0,
                    online: 0,
                    offline: 0,
                    in_progress: 0,
                    submitted: 0,
                    expired: 0
                },
                participants: [],
                serverTime: new Date(now).toISOString()
            }, 200, origin);
        }

        const studentIds = [
            ...new Set(sessionList.map(item => item.student_id))
        ];

        const examIds = [
            ...new Set(sessionList.map(item => item.exam_id))
        ];

        const sessionIds = sessionList.map(item => item.id);

        // 5. Ambil data siswa.
        const { data: students, error: studentError } = await db
            .from('students')
            .select('id, nis, profile_id, class_id')
            .in('id', studentIds);

        if (studentError) throw studentError;

        const studentList = students || [];

        const profileIds = [
            ...new Set(
                studentList
                    .map(item => item.profile_id)
                    .filter(Boolean)
            )
        ];

        const classIds = [
            ...new Set(
                studentList
                    .map(item => item.class_id)
                    .filter(Boolean)
            )
        ];

        // 6. Ambil nama peserta.
        const { data: profiles, error: profileError } =
            profileIds.length > 0
                ? await db
                    .from('profiles')
                    .select('id, full_name')
                    .in('id', profileIds)
                : { data: [], error: null };

        if (profileError) throw profileError;

        // 7. Ambil data kelas.
        const { data: classes, error: classError } =
            classIds.length > 0
                ? await db
                    .from('classes')
                    .select('id, name, grade, major')
                    .in('id', classIds)
                : { data: [], error: null };

        if (classError) throw classError;

        // 8. Ambil nama ujian.
        const { data: exams, error: examError } = await db
            .from('exams')
            .select('id, title')
            .in('id', examIds);

        if (examError) throw examError;

        // 9. Hitung jawaban yang sudah tersimpan.
        const { data: answers, error: answerError } = await db
            .from('exam_answers')
            .select('session_id, question_id')
            .in('session_id', sessionIds);

        if (answerError) throw answerError;

        // 10. Buat lookup data.
        const studentMap = new Map(
            studentList.map(item => [item.id, item])
        );

        const profileMap = new Map(
            (profiles || []).map(item => [item.id, item])
        );

        const classMap = new Map(
            (classes || []).map(item => [item.id, item])
        );

        const examMap = new Map(
            (exams || []).map(item => [item.id, item])
        );

        const answeredMap = new Map<string, Set<string>>();

        for (const answer of answers || []) {
            if (!answeredMap.has(answer.session_id)) {
                answeredMap.set(answer.session_id, new Set());
            }

            answeredMap.get(answer.session_id)!.add(
                answer.question_id
            );
        }

        // 11. Susun informasi peserta.
        let participants = sessionList.map(session => {
            const student = studentMap.get(session.student_id);

            const profile = student?.profile_id
                ? profileMap.get(student.profile_id)
                : null;

            const classInfo = student?.class_id
                ? classMap.get(student.class_id)
                : null;

            const exam = examMap.get(session.exam_id);

            const heartbeat =
                session.last_heartbeat_at ||
                session.last_seen ||
                null;

            const connection = getConnectionStatus(
                heartbeat,
                now
            );

            const deadline = new Date(session.ends_at).getTime();

            const remainingSeconds =
                session.status === 'in_progress' &&
                Number.isFinite(deadline)
                    ? Math.max(
                        0,
                        Math.floor((deadline - now) / 1000)
                    )
                    : 0;

            const answeredQuestions =
                answeredMap.get(session.id)?.size || 0;

            const totalQuestions =
                Number(session.total_questions) || 0;

            const progress = totalQuestions > 0
                ? Math.round(
                    answeredQuestions / totalQuestions * 100
                )
                : 0;

            return {
                session_id: session.id,
                exam_id: session.exam_id,
                exam_title: exam?.title || 'Ujian',

                student_id: student?.id || session.student_id,
                nis: student?.nis || '',
                student_name: profile?.full_name || 'Nama tidak tersedia',

                class: classInfo
                    ? {
                        id: classInfo.id,
                        name: classInfo.name || '',
                        grade: classInfo.grade || '',
                        major: classInfo.major || ''
                    }
                    : null,

                status: session.status,
                connection_status: connection,

                started_at: session.started_at,
                deadline: session.ends_at,
                submitted_at: session.submitted_at,

                last_heartbeat_at: heartbeat,

                remaining_seconds: remainingSeconds,

                total_questions: totalQuestions,
                answered_questions: answeredQuestions,
                unanswered_questions: Math.max(
                    0,
                    totalQuestions - answeredQuestions
                ),
                progress_percentage: progress,

                violation_count: Number(
                    session.violation_count || 0
                )
            };
        });

        // 12. Filter peserta yang belum memulai.
        // Peserta tanpa sesi tidak dapat ditampilkan dari tabel
        // exam_sessions. Daftar penugasan perlu endpoint terpisah.
        if (requestedStatus === 'not_started') {
            participants = [];
        }

        // 13. Filter pencarian nama atau NIS.
        if (search) {
            participants = participants.filter(item =>
                item.student_name.toLowerCase().includes(search) ||
                String(item.nis).toLowerCase().includes(search)
            );
        }

        // 14. Hitung statistik monitoring.
        const summary = {
            total: participants.length,

            online: participants.filter(
                item => item.connection_status === 'online'
            ).length,

            offline: participants.filter(
                item => item.connection_status === 'offline'
            ).length,

            in_progress: participants.filter(
                item => item.status === 'in_progress'
            ).length,

            submitted: participants.filter(
                item => item.status === 'submitted'
            ).length,

            expired: participants.filter(
                item => item.status === 'expired'
            ).length
        };

        return respond({
            success: true,
            message: 'Data monitoring berhasil diambil.',
            summary,
            participants,
            settings: {
                heartbeat_interval_seconds: 20,
                online_threshold_seconds: 60
            },
            serverTime: new Date(now).toISOString()
        }, 200, origin);

    } catch (error) {
        console.error('[EXAM MONITOR ERROR]', error);

        return respond({
            success: false,
            message: 'Gagal mengambil data monitoring peserta.'
        }, 500, origin);
    }
});
