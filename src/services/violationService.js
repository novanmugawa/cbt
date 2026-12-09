
import { supabase, isSupabaseConfigured } from './supabase.js';

/**
 * CBT ASTS - Violation Service
 * Pengelolaan data pelanggaran peserta ujian.
 *
 * Catatan:
 * - Operasi baca mengikuti RLS Supabase.
 * - Penulisan pelanggaran harus dilakukan melalui Edge Function
 *   yang memvalidasi sesi dan identitas peserta.
 * - Jangan menggunakan service_role key di frontend.
 */

function ensureSupabase() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase belum dikonfigurasi.');
    }

    return supabase;
}

function normalizeError(error) {
    if (!error) return 'Terjadi kesalahan yang tidak diketahui.';

    if (error.code === 'PGRST116') {
        return 'Data pelanggaran tidak ditemukan.';
    }

    return error.message || 'Gagal mengambil data pelanggaran.';
}

function normalizeViolation(row) {
    if (!row) return null;

    const session = row.exam_sessions || {};
    const student = session.students || {};
    const profile = student.profiles || {};
    const exam = session.exams || {};
    const subject = exam.subjects || {};
    const classData = student.classes || {};

    return {
        id: row.id,
        session_id: row.session_id || session.id || null,
        student_id: student.id || session.student_id || null,
        student_name: profile.full_name || student.full_name || '-',
        student_number: student.student_number || '',
        nis: student.student_number || '',
        class_id: classData.id || student.class_id || null,
        class_name: classData.name || '',
        exam_id: exam.id || session.exam_id || null,
        exam_title: exam.title || '',
        subject_id: subject.id || exam.subject_id || null,
        subject_name: subject.name || '',
        violation_type: row.violation_type || 'other',
        occurrence_number: row.occurrence_number ?? null,
        action_taken: row.action_taken || null,
        details: row.details || {},
        description: row.details?.description || '',
        metadata: row.details?.metadata || {},
        created_at: row.occurred_at || null
    };
}

function buildQuery(filters = {}) {
    const client = ensureSupabase();

    let query = client
        .from('exam_violations')
        .select(`
            id,
            session_id,
            violation_type,
            details,
            occurrence_number,
            action_taken,
            occurred_at,
            exam_sessions!inner (
                id,
                student_id,
                exam_id,
                students!inner (
                    id,
                    student_number,
                    class_id,
                    profiles (
                        full_name
                    ),
                    classes (
                        id,
                        name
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
                )
            )
        `);

    if (filters.sessionId) {
        query = query.eq('session_id', filters.sessionId);
    }

    if (filters.examId) {
        query = query.eq('exam_sessions.exam_id', filters.examId);
    }

    if (filters.classId) {
        query = query.eq('exam_sessions.students.class_id', filters.classId);
    }

    if (filters.violationType && filters.violationType !== 'all') {
        query = query.eq('violation_type', filters.violationType);
    }

    if (filters.actionTaken && filters.actionTaken !== 'all') {
        query = query.eq('action_taken', filters.actionTaken);
    }

    if (filters.fromDate) {
        query = query.gte('occurred_at', filters.fromDate);
    }

    if (filters.toDate) {
        query = query.lte('occurred_at', filters.toDate);
    }

    if (filters.limit) {
        query = query.limit(Math.min(Number(filters.limit) || 100, 1000));
    }

    return query.order('occurred_at', { ascending: false });
}

/**
 * Mengambil riwayat pelanggaran.
 *
 * Contoh:
 * getViolations({ limit: 200 })
 */
export async function getViolations(filters = {}) {
    try {
        const query = buildQuery(filters);
        const { data, error } = await query;

        if (error) throw error;

        return {
            success: true,
            data: (data || []).map(normalizeViolation),
            count: data?.length || 0
        };
    } catch (error) {
        console.error('getViolations:', error);

        return {
            success: false,
            message: normalizeError(error),
            data: [],
            count: 0
        };
    }
}

/**
 * Mengambil riwayat pelanggaran berdasarkan sesi ujian.
 */
export async function getViolationsBySession(sessionId) {
    if (!sessionId) {
        return {
            success: false,
            message: 'ID sesi ujian wajib diisi.',
            data: []
        };
    }

    return getViolations({
        sessionId,
        limit: 500
    });
}

/**
 * Mengambil riwayat pelanggaran seorang peserta.
 */
export async function getViolationsByStudent(studentId, options = {}) {
    if (!studentId) {
        return {
            success: false,
            message: 'ID peserta wajib diisi.',
            data: []
        };
    }

    try {
        const client = ensureSupabase();

        const { data: sessions, error: sessionError } = await client
            .from('exam_sessions')
            .select('id')
            .eq('student_id', studentId);

        if (sessionError) throw sessionError;

        const sessionIds = (sessions || []).map(item => item.id);

        if (!sessionIds.length) {
            return {
                success: true,
                data: [],
                count: 0
            };
        }

        const { data, error } = await buildQuery({
            ...options,
            limit: options.limit || 500
        }).in('session_id', sessionIds);

        if (error) throw error;

        return {
            success: true,
            data: (data || []).map(normalizeViolation),
            count: data?.length || 0
        };
    } catch (error) {
        console.error('getViolationsByStudent:', error);

        return {
            success: false,
            message: normalizeError(error),
            data: [],
            count: 0
        };
    }
}

/**
 * Statistik pelanggaran.
 * Statistik dihitung dari data yang dapat dibaca oleh pengguna aktif
 * sesuai kebijakan RLS database.
 */
export async function getViolationStatistics(filters = {}) {
    const result = await getViolations({
        ...filters,
        limit: filters.limit || 1000
    });

    if (!result.success) {
        return {
            success: false,
            message: result.message,
            statistics: {
                total: 0,
                low: 0,
                medium: 0,
                high: 0,
                participants: 0,
                byType: {}
            }
        };
    }

    const rows = result.data;

    const statistics = {
        total: rows.length,
        low: 0,
        medium: 0,
        high: 0,
        participants: new Set(
            rows.map(item => item.student_id).filter(Boolean)
        ).size,
        byType: {}
    };

    rows.forEach(item => {
        const severity = item.severity || 'low';

        if (severity === 'low') statistics.low++;
        else if (severity === 'medium') statistics.medium++;
        else if (severity === 'high') statistics.high++;

        const type = item.violation_type || 'other';

        statistics.byType[type] = (statistics.byType[type] || 0) + 1;
    });

    return {
        success: true,
        statistics
    };
}

/**
 * Mengambil pelanggaran terbaru untuk dashboard proktor.
 */
export async function getRecentViolations(limit = 10) {
    return getViolations({
        limit: Math.min(Math.max(Number(limit) || 10, 1), 100)
    });
}

/**
 * Mengambil jumlah pelanggaran berdasarkan sesi.
 */
export async function getViolationCountBySession(sessionId) {
    if (!sessionId) return 0;

    try {
        const client = ensureSupabase();

        const { count, error } = await client
            .from('exam_violations')
            .select('id', { count: 'exact', head: true })
            .eq('session_id', sessionId);

        if (error) throw error;

        return count || 0;
    } catch (error) {
        console.error('getViolationCountBySession:', error);
        return 0;
    }
}

/**
 * Mengambil daftar jenis pelanggaran yang tersedia.
 */
export function getViolationTypes() {
    return [
        { value: 'tab_switch', label: 'Berpindah Tab' },
        { value: 'window_blur', label: 'Keluar dari Jendela Ujian' },
        { value: 'fullscreen_exit', label: 'Keluar dari Fullscreen' },
        { value: 'visibility_hidden', label: 'Halaman Tidak Aktif' },
        { value: 'copy_attempt', label: 'Percobaan Menyalin' },
        { value: 'context_menu', label: 'Membuka Menu Konteks' },
        { value: 'multiple_screen', label: 'Menggunakan Layar Terpisah' }
    ];
}

/**
 * Mencatat pelanggaran melalui Edge Function.
 * Fungsi ini sengaja tidak menulis langsung ke tabel exam_violations.
 *
 * Edge Function exam-violation harus dibuat pada tahap backend.
 */
export async function reportViolation(payload = {}) {
    try {
        const client = ensureSupabase();

        const violationType = payload.violationType || payload.reason;

        if (!payload.sessionId || !violationType) {
            throw new Error('Sesi ujian dan jenis pelanggaran wajib diisi.');
        }

        const { data, error } = await client.functions.invoke(
            'exam-violation',
            {
                body: {
                    session_id: payload.sessionId,
                    violation_type: violationType,
                    description: payload.description || violationType,
                    metadata: {
                        ...(payload.metadata || {}),
                        count: payload.count ?? null,
                        limit: payload.limit ?? null,
                        occurredAt: payload.occurredAt || null
                    }
                }
            }
        );

        if (error) throw error;

        if (!data?.success) {
            throw new Error(data?.message || 'Gagal mengirim laporan pelanggaran.');
        }

        return {
            success: true,
            data: data.data || null,
            message: data.message || 'Pelanggaran berhasil dilaporkan.'
        };
    } catch (error) {
        console.error('reportViolation:', error);

        return {
            success: false,
            message: normalizeError(error)
        };
    }
}
