
import { supabase, isSupabaseConfigured } from './supabase.js';
import { getViolationCountBySession } from './violationService.js';

/**
 * CBT ASTS - Proctor Service
 *
 * Pusat layanan data monitoring pengawas.
 *
 * Semua akses tetap mengikuti RLS Supabase.
 * Untuk produksi, query monitoring sebaiknya dipindahkan
 * ke Edge Function agar data sensitif tidak terbuka langsung.
 */

const DEFAULT_ONLINE_SECONDS = 60;

function getClient() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase belum dikonfigurasi.');
    }

    return supabase;
}

function normalizeError(error) {
    return error?.message || 'Gagal mengambil data monitoring.';
}

function getProfile(student) {
    return student?.profiles || {};
}

function getClass(student) {
    return student?.classes || {};
}

function getExam(session) {
    return session?.exams || {};
}

function getSubject(exam) {
    return exam?.subjects || {};
}

function getHeartbeatStatus(lastSeen, onlineSeconds = DEFAULT_ONLINE_SECONDS) {
    if (!lastSeen) return 'disconnected';

    const elapsed = (Date.now() - new Date(lastSeen).getTime()) / 1000;

    if (!Number.isFinite(elapsed) || elapsed < 0) {
        return 'unknown';
    }

    return elapsed <= onlineSeconds ? 'online' : 'disconnected';
}

function normalizeSession(session) {
    const student = session.students || {};
    const exam = getExam(session);
    const profile = getProfile(student);
    const classData = getClass(student);
    const subject = getSubject(exam);

    const questionOrders = session.exam_question_orders || [];
    const answers = session.exam_answers || [];

    const totalQuestions = questionOrders.length;

    const answeredQuestions = answers.filter(answer => {
        const value = answer.answer_data;
        if (value === null || value === undefined) return false;
        if (typeof value === 'string') return value.trim().length > 0;
        if (Array.isArray(value)) return value.length > 0;
        if (typeof value === 'object') return Object.keys(value).length > 0;
        return true;
    }).length;

    const lastSeen = session.last_heartbeat_at || null;

    const statusMap = {
        started: 'active',
        submitted: 'completed',
        auto_submitted: 'completed',
        expired: 'completed',
        locked: 'locked',
        cancelled: 'cancelled'
    };

    const status = statusMap[session.status] || session.status || 'unknown';

    return {
        id: session.id,
        session_id: session.id,
        student_id: student.id || session.student_id,
        student_name: profile.full_name || student.full_name || '-',
        nis: student.student_number || '',
        class_id: classData.id || student.class_id || null,
        class_name: classData.name || '-',
        major: classData.major || '',
        exam_id: exam.id || session.exam_id,
        exam_title: exam.title || '-',
        subject_id: subject.id || exam.subject_id || null,
        subject_name: subject.name || '-',
        status,
        raw_status: session.status,
        connection_status: getHeartbeatStatus(lastSeen),
        last_seen: lastSeen,
        started_at: session.started_at || null,
        deadline_at: session.deadline_at || null,
        remaining_seconds: ['started', 'locked'].includes(session.status) && session.deadline_at
            ? Math.max(0, Math.ceil((new Date(session.deadline_at).getTime() - Date.now()) / 1000))
            : 0,
        locked_at: session.locked_at || null,
        lock_reason: session.lock_reason || null,
        submitted_at: session.submitted_at || null,
        total_questions: totalQuestions,
        answered_questions: answeredQuestions,
        progress: totalQuestions > 0
            ? Math.round(answeredQuestions / totalQuestions * 100)
            : 0,
        violation_count: Number(session.violation_count || 0)
    };
}

/**
 * Mengambil sesi ujian beserta data peserta.
 *
 * Catatan:
 * Nama relasi dan kolom harus dicocokkan dengan migration
 * dan foreign key Supabase yang benar.
 */
async function fetchSessions(filters = {}) {
    const client = getClient();

    // Belum ada sesi database untuk peserta yang belum memulai ujian.
    // Jangan salah menampilkan sesi aktif sebagai peserta menunggu.
    if (filters.status === 'waiting') return [];

    let query = client
        .from('exam_sessions')
        .select(`
            id,
            student_id,
            exam_id,
            status,
            started_at,
            deadline_at,
            submitted_at,
            last_heartbeat_at,
            locked_at,
            lock_reason,
            violation_count,
            students!inner (
                id,
                student_number,
                class_id,
                profiles (
                    full_name
                ),
                classes (
                    id,
                    name,
                    major
                )
            ),
            exams!inner (
                id,
                title,
                subject_id,
                subjects (
                    id,
                    name
                )
            ),
            exam_question_orders (
                question_id
            ),
            exam_answers (
                question_id,
                answer_data
            )
        `);

    // Ambil sesi tertentu secara langsung agar detail tidak bergantung pada
    // hasil pemindaian 1.000 sesi terbaru (yang bisa tidak memuat sesi lama).
    if (filters.sessionId) {
        query = query.eq('id', filters.sessionId);
    }

    if (filters.examId) {
        query = query.eq('exam_id', filters.examId);
    }

    if (filters.classId) {
        query = query.eq('students.class_id', filters.classId);
    }

    if (filters.studentId) {
        query = query.eq('student_id', filters.studentId);
    }

    if (filters.status) {
        if (filters.status === 'active') {
            query = query.eq('status', 'started');
        } else if (filters.status === 'completed') {
            query = query.in('status', ['submitted', 'auto_submitted', 'expired']);
        } else if (['started', 'submitted', 'auto_submitted', 'locked', 'expired', 'cancelled'].includes(filters.status)) {
            query = query.eq('status', filters.status);
        } else {
            query = query.eq('status', filters.status);
        }
    }

    if (filters.limit) {
        query = query.limit(
            Math.min(Math.max(Number(filters.limit) || 100, 1), 1000)
        );
    }

    const { data, error } = await query.order(
        'started_at',
        { ascending: false, nullsFirst: false }
    );

    if (error) throw error;

    return data || [];
}

/**
 * Mengambil seluruh peserta yang mengikuti ujian.
 */
export async function getMonitoringParticipants(filters = {}) {
    try {
        const client = getClient();
        const { data: response, error } = await client.functions.invoke(
            'staff-dashboard-data',
            { body: { action: 'proctor_monitoring' } }
        );

        if (error) throw error;
        if (!response || response.success === false) {
            throw new Error(response?.message || 'Server tidak memberikan data monitoring.');
        }

        const source = Array.isArray(response.participants)
            ? response.participants
            : Array.isArray(response.data?.participants)
                ? response.data.participants
                : [];

        const statusMap = {
            started: 'active',
            submitted: 'completed',
            auto_submitted: 'completed',
            expired: 'completed',
            locked: 'locked',
            cancelled: 'cancelled',
            waiting: 'waiting'
        };

        let participants = source.map((item) => ({
            id: item.session_id || item.student_id,
            session_id: item.session_id || null,
            student_id: item.student_id || null,
            student_name: item.student_name || '-',
            nis: item.nis || '',
            class_name: item.class_name || '-',
            class_id: item.class_id || null,
            exam_id: item.exam_id || null,
            exam_title: item.exam_title || '-',
            subject_name: item.subject_name || '-',
            status: statusMap[item.status] || item.status || 'unknown',
            raw_status: item.status || 'unknown',
            connection_status: item.connection_status || 'unknown',
            last_seen: item.last_seen || null,
            started_at: item.started_at || null,
            deadline_at: item.deadline_at || null,
            remaining_seconds: Number(item.remaining_seconds || 0),
            total_questions: Number(item.total_questions || 0),
            answered_questions: Number(item.answered_questions || 0),
            progress: Number(item.progress || 0),
            violation_count: Number(item.violation_count || 0)
        }));

        if (filters.examId) participants = participants.filter(item => item.exam_id === filters.examId);
        if (filters.classId) participants = participants.filter(item => item.class_id === filters.classId);
        if (filters.studentId) participants = participants.filter(item => item.student_id === filters.studentId);
        if (filters.status) participants = participants.filter(item =>
            item.status === filters.status ||
            item.raw_status === filters.status
        );

        participants = participants.slice(0, Math.min(Math.max(Number(filters.limit) || 500, 1), 1000));

        return {
            success: true,
            data: participants,
            count: participants.length
        };
    } catch (error) {
        console.error('getMonitoringParticipants:', error);

        return {
            success: false,
            message: normalizeError(error),
            data: [],
            count: 0
        };
    }
}

/**
 * Mengambil detail peserta berdasarkan ID sesi.
 */
export async function getProctorParticipantDetail(sessionId) {
    if (!sessionId) {
        return {
            success: false,
            message: 'ID sesi wajib diisi.',
            data: null
        };
    }

    try {
        // Detail diambil melalui Edge Function agar memakai akses server
        // sekaligus memvalidasi penugasan ruang Proktor.
        const client = getClient();
        const { data: response, error } = await client.functions.invoke(
            'staff-dashboard-data',
            { body: { action: 'proctor_participant_detail', session_id: sessionId } }
        );

        if (error) throw error;
        if (!response || response.success === false) {
            throw new Error(response?.message || response?.error?.message || 'Detail sesi peserta gagal dimuat.');
        }

        const payload = response.session
            ? response
            : (response.data || {});
        const session = payload.session || null;
        if (!session) {
            return {
                success: false,
                message: response.message || 'Sesi peserta tidak ditemukan.',
                data: null
            };
        }

        const participant = normalizeSession(session);
        const violations = (payload.violations || []).map(item => ({
            ...item,
            description: item.description || 'Aktivitas tercatat oleh sistem monitoring.',
            created_at: item.created_at || item.occurred_at || null
        }));

        return {
            success: true,
            data: {
                ...participant,
                violation_count: Number(payload.violation_count ?? session.violation_count ?? 0),
                total_violation_history_count: Number(payload.total_violation_history_count ?? violations.length),
                recovery_count: Number(payload.recovery_count ?? 0),
                violations,
                answers: (session.exam_answers || []).map(answer => ({
                    question_id: answer.question_id,
                    question_type: 'unknown',
                    is_answered: answer.answer_data !== null &&
                        answer.answer_data !== undefined &&
                        (typeof answer.answer_data === 'object'
                            ? Object.keys(answer.answer_data).length > 0
                            : String(answer.answer_data).trim() !== '')
                }))
            }
        };
    } catch (error) {
        console.error('getProctorParticipantDetail:', error);

        return {
            success: false,
            message: normalizeError(error),
            data: null
        };
    }
}

/**
 * Mengambil statistik utama dashboard proktor.
 */
export async function getProctorStatistics(filters = {}) {
    const result = await getMonitoringParticipants({
        ...filters,
        limit: filters.limit || 1000
    });

    if (!result.success) {
        return {
            success: false,
            message: result.message,
            stats: {
                totalParticipants: 0,
                activeParticipants: 0,
                completedParticipants: 0,
                disconnectedParticipants: 0,
                waitingParticipants: 0,
                totalViolations: 0
            }
        };
    }

    const participants = result.data;

    const stats = {
        totalParticipants: participants.length,
        activeParticipants: participants.filter(item =>
            item.status === 'active' &&
            item.connection_status === 'online'
        ).length,
        completedParticipants: participants.filter(item =>
            item.status === 'completed'
        ).length,
        disconnectedParticipants: participants.filter(item =>
            item.status === 'active' &&
            item.connection_status === 'disconnected'
        ).length,
        waitingParticipants: participants.filter(item =>
            item.status === 'waiting'
        ).length,
        totalViolations: participants.reduce(
            (total, item) => total + item.violation_count,
            0
        )
    };

    return {
        success: true,
        stats
    };
}

/**
 * Mengambil aktivitas pelanggaran terbaru.
 */
export async function getProctorRecentActivities(limit = 10) {
    try {
        const client = getClient();

        const { data, error } = await client
            .from('exam_violations')
            .select(`
                id,
                session_id,
                violation_type,
                details,
                occurred_at,
                exam_sessions (
                    students (
                        student_number,
                        profiles (
                            full_name
                        )
                    ),
                    exams (
                        title
                    )
                )
            `)
            .order('occurred_at', { ascending: false })
            .limit(Math.min(Math.max(Number(limit) || 10, 1), 100));

        if (error) throw error;

        const activities = (data || []).map(item => {
            const session = item.exam_sessions || {};
            const student = session.students || {};
            const profile = student.profiles || {};
            const exam = session.exams || {};

            return {
                id: item.id,
                session_id: item.session_id,
                student_name: profile.full_name || '-',
                nis: student.student_number || '',
                exam_title: exam.title || '-',
                violation_type: item.violation_type,
                description: item.details?.description || '',
                created_at: item.occurred_at
            };
        });

        return {
            success: true,
            data: activities
        };
    } catch (error) {
        console.error('getProctorRecentActivities:', error);

        return {
            success: false,
            message: normalizeError(error),
            data: []
        };
    }
}

/**
 * Mengambil daftar peserta dengan jumlah pelanggaran terbanyak.
 */
export async function getParticipantsWithMostViolations(filters = {}) {
    const result = await getMonitoringParticipants({
        ...filters,
        limit: filters.limit || 1000
    });

    if (!result.success) {
        return {
            success: false,
            message: result.message,
            data: []
        };
    }

    const data = [...result.data]
        .filter(item => item.violation_count > 0)
        .sort((a, b) => b.violation_count - a.violation_count);

    return {
        success: true,
        data
    };
}

/**
 * Mengambil status koneksi peserta berdasarkan heartbeat.
 */
export function getParticipantConnectionStatus(
    lastSeen,
    onlineSeconds = DEFAULT_ONLINE_SECONDS
) {
    return getHeartbeatStatus(lastSeen, onlineSeconds);
}

/**
 * Memperbarui tampilan monitoring secara berkala.
 *
 * Gunakan fungsi ini dengan interval dari halaman proktor.
 */
export function startProctorMonitoring(
    callback,
    filters = {},
    intervalMs = 20000
) {
    if (typeof callback !== 'function') {
        throw new Error('Callback monitoring harus berupa fungsi.');
    }

    let stopped = false;
    let timer = null;

    const refresh = async () => {
        if (stopped) return;

        const result = await getMonitoringParticipants(filters);

        if (!stopped) {
            callback(result);
        }

        if (!stopped) {
            timer = setTimeout(refresh, intervalMs);
        }
    };

    refresh();

    return {
        stop() {
            stopped = true;

            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
        },

        async refresh() {
            if (stopped) return;

            if (timer) clearTimeout(timer);

            const result = await getMonitoringParticipants(filters);

            if (!stopped) callback(result);
        }
    };
}


/**
 * Membuka kembali sesi terkunci melalui Edge Function yang memvalidasi
 * peran dan penugasan ruang proktor di server.
 */
export async function reopenLockedExamSession(sessionId, note = '', extensionMinutes = 0) {
    if (!sessionId) {
        return { success: false, message: 'ID sesi wajib diisi.' };
    }

    try {
        const client = getClient();
        const { data, error } = await client.functions.invoke(
            'proctor-session-recovery',
            { body: { session_id: sessionId, note, extension_minutes: extensionMinutes } }
        );

        if (error) throw error;
        if (!data?.success) {
            return { success: false, message: data?.message || 'Sesi gagal dipulihkan.' };
        }

        return { success: true, data, message: data.message };
    } catch (error) {
        console.error('reopenLockedExamSession:', error);
        return { success: false, message: normalizeError(error) };
    }
}
