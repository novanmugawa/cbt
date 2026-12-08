
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { authenticateRequest } from '../_shared/auth.ts';
import { handleCors, getCorsHeaders } from '../_shared/cors.ts';

interface SyncRequest {
    sessionId: string;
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
                message: auth.error || 'Sesi login tidak valid.'
            }, auth.status || 401, origin);
        }

        if (auth.user.role !== 'student') {
            return respond({
                success: false,
                message: 'Akses hanya untuk peserta ujian.'
            }, 403, origin);
        }

        // 2. Validasi input.
        const input = await req.json() as SyncRequest;

        if (
            !input ||
            typeof input.sessionId !== 'string' ||
            !/^[0-9a-f-]{36}$/i.test(input.sessionId)
        ) {
            return respond({
                success: false,
                message: 'ID sesi tidak valid.'
            }, 422, origin);
        }

        const db = getAdminClient();

        // 3. Cari identitas siswa.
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

        // 4. Ambil sesi yang dimiliki peserta.
        const { data: session, error: sessionError } = await db
            .from('exam_sessions')
            .select(`
                id,
                exam_id,
                student_id,
                started_at,
                ends_at,
                status,
                violation_count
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

        // 5. Periksa status sesi.
        if (session.status !== 'in_progress') {
            return respond({
                success: false,
                message: 'Sesi ujian tidak lagi aktif.',
                sessionStatus: session.status
            }, 409, origin);
        }

        // 6. Periksa batas waktu menggunakan jam server.
        const now = new Date();
        const deadline = new Date(session.ends_at);

        if (!Number.isFinite(deadline.getTime())) {
            throw new Error('Batas waktu sesi tidak valid.');
        }

        if (now.getTime() >= deadline.getTime()) {
            const { error: expireError } = await db
                .from('exam_sessions')
                .update({
                    status: 'expired'
                })
                .eq('id', session.id)
                .eq('status', 'in_progress');

            if (expireError) throw expireError;

            return respond({
                success: false,
                expired: true,
                message: 'Waktu ujian telah habis.',
                sessionStatus: 'expired',
                serverTime: now.toISOString(),
                deadline: session.ends_at
            }, 409, origin);
        }

        // 7. Periksa apakah ujian masih aktif.
        const { data: exam, error: examError } = await db
            .from('exams')
            .select('id, is_active, end_time')
            .eq('id', session.exam_id)
            .maybeSingle();

        if (examError) throw examError;

        if (!exam || exam.is_active === false) {
            return respond({
                success: false,
                message: 'Ujian telah dinonaktifkan oleh administrator.',
                sessionStatus: 'blocked'
            }, 403, origin);
        }

        // Jika jadwal ujian berakhir lebih dahulu daripada
        // batas waktu sesi, ujian harus dihentikan.
        const examEnd = new Date(exam.end_time).getTime();

        if (
            Number.isFinite(examEnd) &&
            now.getTime() >= examEnd
        ) {
            const { error: expireError } = await db
                .from('exam_sessions')
                .update({
                    status: 'expired'
                })
                .eq('id', session.id)
                .eq('status', 'in_progress');

            if (expireError) throw expireError;

            return respond({
                success: false,
                expired: true,
                message: 'Jadwal ujian telah berakhir.',
                sessionStatus: 'expired',
                serverTime: now.toISOString()
            }, 409, origin);
        }

        // 8. Perbarui heartbeat.
        // Kolom last_heartbeat_at harus tersedia di migration.
        const { error: heartbeatError } = await db
            .from('exam_sessions')
            .update({
                last_heartbeat_at: now.toISOString(),
                last_seen: now.toISOString()
            })
            .eq('id', session.id)
            .eq('status', 'in_progress');

        if (heartbeatError) throw heartbeatError;

        // 9. Hitung sisa waktu berdasarkan jam server.
        const remainingMilliseconds =
            deadline.getTime() - now.getTime();

        const remainingSeconds = Math.max(
            0,
            Math.floor(remainingMilliseconds / 1000)
        );

        // 10. Kirim status sesi.
        return respond({
            success: true,
            message: 'Sinkronisasi berhasil.',
            session: {
                id: session.id,
                exam_id: session.exam_id,
                status: session.status,
                started_at: session.started_at,
                deadline: session.ends_at,
                violation_count: session.violation_count || 0
            },
            serverTime: now.toISOString(),
            remainingSeconds,
            heartbeatInterval: 20
        }, 200, origin);

    } catch (error) {
        console.error('[EXAM SYNC ERROR]', error);

        return respond({
            success: false,
            message: 'Sinkronisasi gagal. Periksa koneksi internet Anda.'
        }, 500, origin);
    }
});
