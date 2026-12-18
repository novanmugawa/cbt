
//import { APP_CONFIG } from '../../config/app-config.js';

/**
 * CBT ASTS - Dashboard Peserta
 * Lokasi: src/pages/student/DashboardSiswa.js
 *
 * Data ditampilkan dari layanan aplikasi.
 * Validasi akses, jadwal, penugasan, dan status ujian
 * tetap wajib dilakukan oleh backend Supabase.
 */

let activeDashboardInstance = null;

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function parseDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
    const date = parseDate(value);
    if (!date) return '-';

    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    }).format(date);
}

function formatTime(value) {
    const date = parseDate(value);
    if (!date) return '-';

    return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(date);
}

function normalizeStudent(student = {}) {
    return {
        id: student.id || student.student_id || '',
        name: student.full_name || student.name || student.nama || 'Peserta',
        nis: student.student_number || student.nis || student.nisn || student.username || '-',
        className:
            student.class_name ||
            student.class?.name ||
            student.class?.class_name ||
            student.kelas ||
            '-',
        major:
            student.major ||
            student.program_keahlian ||
            student.jurusan ||
            'Peserta Asesmen'
    };
}

function normalizeExam(exam = {}) {
    return {
        id: exam.id || '',
        title:
            exam.title ||
            exam.exam_name ||
            exam.name ||
            'Ujian',
        subject:
            exam.subject_name ||
            exam.subject?.name ||
            exam.subject?.subject_name ||
            exam.mapel ||
            '-',
        description: exam.instructions || exam.description || '',
        duration: Number(exam.duration_minutes || exam.duration || 0),
        startAt: exam.starts_at || exam.start_at || exam.start_time || exam.exam_start || null,
        endAt: exam.ends_at || exam.end_at || exam.end_time || exam.exam_end || null,
        status: String(exam.status || '').toLowerCase(),
        sessionStatus: String(
            exam.session_status ||
            exam.my_session?.status ||
            ''
        ).toLowerCase(),
        sessionId: exam.session_id || exam.my_session?.id || '',
        totalQuestions: Number(exam.total_questions || exam.question_count || 0),
        requireToken: Boolean(exam.require_token || exam.token_required)
    };
}

function getExamState(exam) {
    const now = Date.now();
    const start = parseDate(exam.startAt)?.getTime();
    const end = parseDate(exam.endAt)?.getTime();

    if (['submitted', 'auto_submitted', 'completed', 'graded', 'finished'].includes(exam.sessionStatus)) {
        return {
            key: 'completed',
            label: 'Selesai',
            description: 'Ujian telah dikumpulkan',
            action: 'result'
        };
    }

    if (['in_progress', 'started', 'active'].includes(exam.sessionStatus)) {
        return {
            key: 'ongoing',
            label: 'Sedang dikerjakan',
            description: 'Anda memiliki sesi ujian aktif',
            action: 'continue'
        };
    }

    if (['cancelled', 'canceled', 'archived', 'completed'].includes(exam.status) || ['expired', 'locked'].includes(exam.sessionStatus)) {
        return {
            key: 'closed',
            label: 'Ditutup',
            description: 'Ujian tidak tersedia',
            action: 'none'
        };
    }

    if (start && now < start) {
        return {
            key: 'upcoming',
            label: 'Belum dimulai',
            description: `Mulai ${formatDate(exam.startAt)} · ${formatTime(exam.startAt)}`,
            action: 'view'
        };
    }

    if (end && now > end) {
        return {
            key: 'closed',
            label: 'Waktu berakhir',
            description: 'Jadwal ujian telah berakhir',
            action: 'none'
        };
    }

    if (exam.status === 'published' || exam.status === 'ongoing' || exam.status === 'active' || !exam.status) {
        return {
            key: 'available',
            label: 'Tersedia',
            description: 'Ujian dapat diikuti sesuai ketentuan',
            action: 'view'
        };
    }

    return {
        key: 'upcoming',
        label: 'Menunggu jadwal',
        description: 'Periksa kembali jadwal ujian',
        action: 'view'
    };
}

function normalizeResult(result = {}) {
    return {
        examId: result.exam_id || result.exam?.id || '',
        title:
            result.exam_title ||
            result.exam?.title ||
            result.exam?.exam_name ||
            'Ujian',
        subject:
            result.subject_name ||
            result.exam?.subject_name ||
            result.exam?.subject?.name ||
            '-',
        score: result.final_score ?? result.total_score ?? null,
        status: String(result.status || '').toLowerCase(),
        submittedAt: result.submitted_at || result.completed_at || null
    };
}

function renderExamCard(exam) {
    const state = getExamState(exam);
    const actionLabels = {
        view: 'Lihat Petunjuk',
        continue: 'Lanjutkan Ujian',
        result: 'Lihat Hasil',
        none: 'Tidak Tersedia'
    };

    const actionDisabled = state.action === 'none';

    return `
        <article class="cbt-dashboard-exam-card">
            <div class="cbt-dashboard-exam-top">
                <span class="cbt-dashboard-exam-icon">📝</span>
                <span class="cbt-dashboard-status ${state.key}">
                    ${escapeHTML(state.label)}
                </span>
            </div>

            <div class="cbt-dashboard-exam-content">
                <span class="cbt-dashboard-exam-subject">
                    ${escapeHTML(exam.subject)}
                </span>
                <h3>${escapeHTML(exam.title)}</h3>
                ${exam.description ? `
                    <p>${escapeHTML(exam.description)}</p>
                ` : ''}
            </div>

            <div class="cbt-dashboard-exam-meta">
                <div>
                    <span>📅</span>
                    <small>${escapeHTML(formatDate(exam.startAt))}</small>
                </div>
                <div>
                    <span>🕘</span>
                    <small>Mulai: ${escapeHTML(formatTime(exam.startAt))}</small>
                </div>
                <div>
                    <span>🏁</span>
                    <small>Batas: ${escapeHTML(formatTime(exam.endAt))}</small>
                </div>
                <div>
                    <span>⏱</span>
                    <small>${exam.duration > 0 ? `${exam.duration} menit` : 'Durasi sesuai pengaturan'}</small>
                </div>
                <div>
                    <span>📚</span>
                    <small>${exam.totalQuestions > 0 ? `${exam.totalQuestions} soal` : 'Jumlah soal sesuai pengaturan'}</small>
                </div>
            </div>

            <div class="cbt-dashboard-exam-bottom">
                <span class="cbt-dashboard-exam-description">
                    ${escapeHTML(state.description)}
                </span>

                <button
                    type="button"
                    class="cbt-dashboard-exam-button"
                    data-action="${state.action}"
                    data-id="${escapeHTML(exam.id)}"
                    ${actionDisabled ? 'disabled' : ''}>
                    ${escapeHTML(actionLabels[state.action] || 'Lihat Petunjuk')}
                    ${actionDisabled ? '' : '<span aria-hidden="true">→</span>'}
                </button>
            </div>
        </article>
    `;
}

function renderResultRow(result) {
    const isGraded = ['graded', 'completed', 'published', 'released']
        .includes(result.status);

    return `
        <div class="cbt-dashboard-history-row">
            <div class="cbt-dashboard-history-icon">📘</div>

            <div class="cbt-dashboard-history-info">
                <strong>${escapeHTML(result.title)}</strong>
                <span>${escapeHTML(result.subject)}</span>
                <small>${escapeHTML(formatDate(result.submittedAt))}</small>
            </div>

            <div class="cbt-dashboard-history-score">
                <strong>${isGraded && result.score !== null
                    ? escapeHTML(Number(result.score).toLocaleString('id-ID'))
                    : '—'}</strong>
                <span>${isGraded ? 'Nilai tersedia' : 'Menunggu penilaian'}</span>
            </div>
        </div>
    `;
}

/**
 * Menampilkan dashboard peserta.
 *
 * @param {HTMLElement|string} target
 * @param {Object} options
 * @param {Object} options.student
 * @param {Array} options.exams
 * @param {Array} options.results
 * @param {Function} options.onOpenExam
 * @param {Function} options.onContinueExam
 * @param {Function} options.onViewResult
 * @param {Function} options.onLogout
 * @param {Function} options.onRefresh
 */
export function renderDashboardSiswa(target, {
    student = {},
    exams = [],
    results = [],
    onOpenExam = () => {},
    onContinueExam = () => {},
    onViewResult = () => {},
    onLogout = () => {},
    onRefresh = () => {}
} = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        throw new Error('Elemen tujuan dashboard siswa tidak ditemukan.');
    }

    destroyDashboardSiswa();

    const participant = normalizeStudent(student);
    const normalizedExams = exams.map(normalizeExam);
    const normalizedResults = results.map(normalizeResult);

    const states = normalizedExams.map(getExamState);

    const availableCount = states.filter(item =>
        ['available', 'upcoming'].includes(item.key)
    ).length;

    const ongoingCount = states.filter(item =>
        item.key === 'ongoing'
    ).length;

    const completedCount = states.filter(item =>
        item.key === 'completed'
    ).length;

    const firstName = participant.name.split(' ')[0];

    container.innerHTML = `
        <section class="cbt-dashboard-page">

            <header class="cbt-dashboard-header">
                <div class="cbt-dashboard-brand">
                    <span class="cbt-dashboard-brand-icon">✓</span>
                    <div>
                        <strong>CBT ASTS</strong>
                        <small>SMK Muhammadiyah 3 Wates</small>
                    </div>
                </div>

                <div class="cbt-dashboard-header-actions">
                    <span class="cbt-dashboard-header-user">
                        <span class="cbt-dashboard-user-avatar">
                            ${escapeHTML(participant.name.charAt(0).toUpperCase())}
                        </span>
                        <span>${escapeHTML(participant.name)}</span>
                    </span>

                    <button type="button" data-action="logout"
                        class="cbt-dashboard-logout">
                        Keluar
                    </button>
                </div>
            </header>

            <main class="cbt-dashboard-content">

                <section class="cbt-dashboard-welcome">
                    <div class="cbt-dashboard-welcome-content">
                        <span class="cbt-dashboard-welcome-label">
                            DASHBOARD PESERTA ASESMEN
                        </span>
                        <h1>Selamat datang, ${escapeHTML(firstName)}! 👋</h1>
                        <p>
                            Selamat datang di sistem CBT ASTS.
                            Persiapkan diri dan kerjakan asesmen dengan jujur.
                        </p>
                        <div class="cbt-dashboard-academic">
                            <span>📅</span>
                            Tahun Pelajaran 2026/2027 · Semester Genap
                        </div>
                    </div>
                    <div class="cbt-dashboard-welcome-art" aria-hidden="true">
                        <div class="cbt-dashboard-art-circle">✎</div>
                        <span>✦</span>
                    </div>
                </section>

                <section class="cbt-dashboard-profile">
                    <div class="cbt-dashboard-profile-main">
                        <div class="cbt-dashboard-profile-avatar">
                            ${escapeHTML(participant.name.charAt(0).toUpperCase())}
                        </div>
                        <div>
                            <span>IDENTITAS PESERTA</span>
                            <h2>${escapeHTML(participant.name)}</h2>
                            <p>${escapeHTML(participant.nis)} · ${escapeHTML(participant.className)}</p>
                        </div>
                    </div>
                    <div class="cbt-dashboard-profile-major">
                        <small>Program Keahlian</small>
                        <strong>${escapeHTML(participant.major)}</strong>
                    </div>
                </section>

                <section class="cbt-dashboard-summary">
                    <div class="cbt-dashboard-summary-card">
                        <span class="cbt-dashboard-summary-icon blue">📋</span>
                        <div>
                            <strong>${normalizedExams.length}</strong>
                            <span>Total ujian</span>
                        </div>
                    </div>

                    <div class="cbt-dashboard-summary-card">
                        <span class="cbt-dashboard-summary-icon orange">◷</span>
                        <div>
                            <strong>${ongoingCount}</strong>
                            <span>Sedang dikerjakan</span>
                        </div>
                    </div>

                    <div class="cbt-dashboard-summary-card">
                        <span class="cbt-dashboard-summary-icon green">✓</span>
                        <div>
                            <strong>${completedCount}</strong>
                            <span>Ujian selesai</span>
                        </div>
                    </div>

                    <div class="cbt-dashboard-summary-card">
                        <span class="cbt-dashboard-summary-icon purple">📌</span>
                        <div>
                            <strong>${availableCount}</strong>
                            <span>Belum selesai / tersedia</span>
                        </div>
                    </div>
                </section>

                <section class="cbt-dashboard-section">
                    <div class="cbt-dashboard-section-heading">
                        <div>
                            <span class="cbt-dashboard-section-eyebrow">ASESMEN SAYA</span>
                            <h2>Daftar Ujian</h2>
                            <p>Pilih ujian yang telah ditugaskan kepada Anda.</p>
                        </div>

                        <button type="button" class="cbt-dashboard-refresh"
                            data-action="refresh">
                            ↻ Perbarui
                        </button>
                    </div>

                    <div class="cbt-dashboard-exam-list">
                        ${normalizedExams.length
                            ? normalizedExams.map(renderExamCard).join('')
                            : `
                                <div class="cbt-dashboard-empty">
                                    <div>📭</div>
                                    <strong>Belum ada ujian tersedia</strong>
                                    <p>Daftar ujian akan muncul setelah guru atau admin memberikan penugasan.</p>
                                </div>
                            `}
                    </div>
                </section>

                <section class="cbt-dashboard-section cbt-dashboard-history">
                    <div class="cbt-dashboard-section-heading">
                        <div>
                            <span class="cbt-dashboard-section-eyebrow">REKAP ASESMEN</span>
                            <h2>Riwayat Ujian</h2>
                            <p>Informasi ujian yang telah Anda kumpulkan.</p>
                        </div>
                    </div>

                    <div class="cbt-dashboard-history-list">
                        ${normalizedResults.length
                            ? normalizedResults.map(renderResultRow).join('')
                            : `
                                <div class="cbt-dashboard-empty cbt-dashboard-empty-small">
                                    <div>📚</div>
                                    <strong>Belum ada riwayat ujian</strong>
                                    <p>Riwayat akan muncul setelah Anda menyelesaikan ujian.</p>
                                </div>
                            `}
                    </div>
                </section>

                <footer class="cbt-dashboard-footer">
                    <span>CBT ASTS · SMK Muhammadiyah 3 Wates</span>
                    <span>Tahun Pelajaran 2026/2027</span>
                </footer>

            </main>
        </section>
    `;

    async function handleClick(event) {
        const button = event.target.closest('[data-action]');
        if (!button || !container.contains(button)) return;

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (action === 'logout') {
            await onLogout();
            return;
        }

        if (action === 'refresh') {
            if (button.disabled) return;

            button.disabled = true;
            button.textContent = 'Memperbarui...';

            try {
                await onRefresh();
            } catch (error) {
                console.error('Gagal memperbarui dashboard:', error);
                button.disabled = false;
                button.textContent = '↻ Perbarui';
                throw error;
            }

            if (button.isConnected) {
                button.disabled = false;
                button.textContent = '↻ Perbarui';
            }

            return;
        }

        const selectedExam = normalizedExams.find(exam => exam.id === id);
        if (!selectedExam) return;

        if (action === 'view') {
            await onOpenExam(selectedExam);
        } else if (action === 'continue') {
            await onContinueExam(selectedExam);
        } else if (action === 'result') {
            const selectedResult = normalizedResults.find(
                result => result.examId === id
            );

            await onViewResult(selectedResult || selectedExam);
        }
    }

    container.addEventListener('click', handleClick);

    const instance = {
        destroy() {
            container.removeEventListener('click', handleClick);
            container.innerHTML = '';
        }
    };

    activeDashboardInstance = instance;

    return instance;
}

export function destroyDashboardSiswa() {
    if (activeDashboardInstance) {
        activeDashboardInstance.destroy();
        activeDashboardInstance = null;
    }
}
