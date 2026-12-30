/**
 * CBT ASTS - Detail Peserta
 * SMK Muhammadiyah 3 Wates
 *
 * Menampilkan:
 * - Identitas peserta
 * - Informasi ujian
 * - Waktu dan progres pengerjaan
 * - Status koneksi
 * - Ringkasan jawaban
 * - Riwayat pelanggaran
 * - Status pengumpulan ujian
 */

let detailState = null;

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
}[char]));

const formatDateTime = value => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
};

const formatDuration = seconds => {
    const value = Math.max(0, Number(seconds) || 0);
    const hours = Math.floor(value / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    const remainingSeconds = value % 60;

    if (hours > 0) {
        return `${hours} jam ${minutes} menit`;
    }

    if (minutes > 0) {
        return `${minutes} menit ${remainingSeconds} detik`;
    }

    return `${remainingSeconds} detik`;
};

const statusInfo = status => {
    const map = {
        active: ['Sedang Mengerjakan', 'active'],
        in_progress: ['Sedang Mengerjakan', 'active'],
        submitted: ['Sudah Dikumpulkan', 'completed'],
        completed: ['Selesai', 'completed'],
        disconnected: ['Koneksi Terputus', 'disconnected'],
        waiting: ['Menunggu', 'waiting'],
        not_started: ['Belum Memulai', 'waiting'],
        expired: ['Waktu Habis', 'expired'],
        violation: ['Perlu Pemeriksaan', 'warning']
    };

    return map[status] || [status || 'Tidak diketahui', 'waiting'];
};

const connectionInfo = status => {
    if (status === 'online') {
        return { label: 'Online', className: 'online' };
    }

    if (status === 'offline') {
        return { label: 'Offline', className: 'offline' };
    }

    return { label: 'Belum diketahui', className: 'unknown' };
};

const violationLabel = type => {
    const map = {
        tab_switch: 'Berpindah tab atau aplikasi',
        window_blur: 'Keluar dari jendela ujian',
        fullscreen_exit: 'Keluar dari mode layar penuh',
        page_hidden: 'Halaman ujian tidak aktif',
        disconnect: 'Koneksi terputus',
        reconnect: 'Koneksi tersambung kembali',
        manual: 'Catatan manual dari proktor'
    };

    return map[type] || type || 'Aktivitas lainnya';
};

const renderViolation = (item, index) => `
    <div class="cbt-detail-timeline-item">
        <div class="cbt-detail-timeline-marker ${item.violation_type === 'reconnect' ? 'success' : 'warning'}">
            ${item.violation_type === 'reconnect' ? '✓' : '!'}
        </div>

        <div class="cbt-detail-timeline-content">
            <strong>${escapeHTML(violationLabel(item.violation_type))}</strong>
            <p>${escapeHTML(item.description || 'Aktivitas tercatat oleh sistem monitoring.')}</p>
            <small>${escapeHTML(formatDateTime(item.created_at))}</small>
        </div>

        <span class="cbt-detail-timeline-number">${index + 1}</span>
    </div>
`;

const renderAnswerSummary = answers => {
    const summary = {
        answered: 0,
        unanswered: 0,
        essay: 0,
        mcq: 0
    };

    answers.forEach(item => {
        const isAnswered = item.is_answered ??
            (item.answer !== null && item.answer !== undefined && item.answer !== '');

        if (isAnswered) {
            summary.answered++;
        } else {
            summary.unanswered++;
        }

        if (item.question_type === 'essay') {
            summary.essay++;
        } else {
            summary.mcq++;
        }
    });

    return summary;
};

const renderDetail = () => {
    const { target, participant, violations, answers, loading } = detailState;

    if (loading) {
        target.innerHTML = `
            <div class="cbt-detail-loading">
                <div class="cbt-detail-spinner"></div>
                <p>Memuat detail peserta...</p>
            </div>
        `;
        return;
    }

    if (!participant) {
        target.innerHTML = `
            <div class="cbt-detail-empty">
                <div>🔎</div>
                <h2>Data peserta tidak ditemukan</h2>
                <p>Data sesi peserta belum tersedia atau tidak dapat diakses.</p>
                <button data-action="back" type="button">Kembali ke Monitoring</button>
            </div>
        `;
        attachEvents();
        return;
    }

    const [statusLabel, statusClass] = statusInfo(participant.status);
    const connection = connectionInfo(participant.connection_status);

    const totalQuestions = Number(participant.total_questions) || answers.length;
    const answeredQuestions = answers.length
        ? renderAnswerSummary(answers).answered
        : Number(participant.answered_questions) || 0;

    const progress = totalQuestions
        ? Math.max(0, Math.min(100, Number(participant.progress) ||
            (answeredQuestions / totalQuestions * 100)))
        : 0;

    const answerSummary = renderAnswerSummary(answers);

    // Counter aktif berasal langsung dari sesi; nilai 0 tidak boleh diganti jumlah riwayat.
    const violationCount = Number(participant.violation_count ?? 0);
    const totalViolationHistory = Number(participant.total_violation_history_count ?? violations.length);
    const recoveryCount = Number(participant.recovery_count ?? 0);

    const remaining = participant.remaining_seconds !== undefined
        ? formatDuration(participant.remaining_seconds)
        : '-';

    target.innerHTML = `
        <section class="cbt-detail-page">

            <header class="cbt-detail-heading">
                <div>
                    <div class="cbt-detail-eyebrow">PENGAWASAN PESERTA</div>
                    <h1>Detail Peserta</h1>
                    <p>Informasi lengkap aktivitas dan kondisi sesi ujian peserta.</p>
                </div>

                <div class="cbt-detail-heading-actions">
                    <button class="cbt-detail-button secondary"
                        data-action="back" type="button">← Kembali</button>
                    <button class="cbt-detail-button primary"
                        data-action="refresh" type="button">↻ Perbarui</button>
                </div>
            </header>

            <section class="cbt-detail-profile">
                <div class="cbt-detail-profile-avatar">
                    ${escapeHTML((participant.student_name || '?').trim().charAt(0).toUpperCase())}
                </div>

                <div class="cbt-detail-profile-info">
                    <div class="cbt-detail-profile-name">
                        ${escapeHTML(participant.student_name || '-')}
                    </div>
                    <div class="cbt-detail-profile-meta">
                        NIS: ${escapeHTML(participant.nis || '-')}
                        <span>•</span>
                        ${escapeHTML(participant.class_name || '-')}
                    </div>
                    <div class="cbt-detail-profile-badges">
                        <span class="cbt-detail-status ${statusClass}">
                            ${escapeHTML(statusLabel)}
                        </span>
                        <span class="cbt-detail-connection ${connection.className}">
                            <i></i>${escapeHTML(connection.label)}
                        </span>
                    </div>
                </div>

                <div class="cbt-detail-profile-actions">
                    <button class="cbt-detail-button outline"
                        data-action="violations" type="button">
                        Lihat Pelanggaran
                    </button>
                    ${participant.status === 'locked' ? `
                        <button class="cbt-detail-button primary"
                            data-action="recover" type="button">
                            Buka Kembali Sesi
                        </button>
                    ` : ''}
                </div>
            </section>

            <div class="cbt-detail-stat-grid">
                <div class="cbt-detail-stat-card">
                    <span>📋</span>
                    <small>Total Soal</small>
                    <strong>${totalQuestions}</strong>
                </div>
                <div class="cbt-detail-stat-card">
                    <span>✓</span>
                    <small>Sudah Dijawab</small>
                    <strong>${answeredQuestions}</strong>
                </div>
                <div class="cbt-detail-stat-card">
                    <span>◷</span>
                    <small>Sisa Waktu</small>
                    <strong>${escapeHTML(remaining)}</strong>
                </div>
                <div class="cbt-detail-stat-card">
                    <span>⚠</span>
                    <small>Pelanggaran Aktif</small>
                    <strong>${violationCount}</strong>
                </div>
                <div class="cbt-detail-stat-card">
                    <span>▤</span>
                    <small>Total Riwayat</small>
                    <strong>${totalViolationHistory}</strong>
                </div>
                <div class="cbt-detail-stat-card">
                    <span>↻</span>
                    <small>Pemulihan Proktor</small>
                    <strong>${recoveryCount}</strong>
                </div>
            </div>

            <div class="cbt-detail-main-grid">

                <section class="cbt-detail-panel">
                    <div class="cbt-detail-panel-heading">
                        <h2>Informasi Peserta</h2>
                        <span>IDENTITAS</span>
                    </div>

                    <div class="cbt-detail-info-list">
                        <div><small>Nama Lengkap</small><strong>${escapeHTML(participant.student_name || '-')}</strong></div>
                        <div><small>NIS</small><strong>${escapeHTML(participant.nis || '-')}</strong></div>
                        <div><small>Kelas</small><strong>${escapeHTML(participant.class_name || '-')}</strong></div>
                        <div><small>Program Keahlian</small><strong>${escapeHTML(participant.major || '-')}</strong></div>
                        <div><small>ID Sesi</small><strong>${escapeHTML(participant.session_id || '-')}</strong></div>
                    </div>
                </section>

                <section class="cbt-detail-panel">
                    <div class="cbt-detail-panel-heading">
                        <h2>Informasi Ujian</h2>
                        <span>ASESMEN</span>
                    </div>

                    <div class="cbt-detail-info-list">
                        <div><small>Nama Ujian</small><strong>${escapeHTML(participant.exam_title || '-')}</strong></div>
                        <div><small>Mata Pelajaran</small><strong>${escapeHTML(participant.subject_name || '-')}</strong></div>
                        <div><small>Guru Pengampu</small><strong>${escapeHTML(participant.teacher_name || '-')}</strong></div>
                        <div><small>Durasi Ujian</small><strong>${escapeHTML(participant.duration_minutes || '-')} menit</strong></div>
                        <div><small>Token Ujian</small><strong>${escapeHTML(participant.token_used ? 'Sudah diverifikasi' : 'Tidak tersedia')}</strong></div>
                    </div>
                </section>

            </div>

            <section class="cbt-detail-panel">
                <div class="cbt-detail-panel-heading">
                    <h2>Progres Pengerjaan</h2>
                    <span>${Math.round(progress)}%</span>
                </div>

                <div class="cbt-detail-progress-overview">
                    <div class="cbt-detail-progress-track">
                        <div style="width:${progress}%"></div>
                    </div>
                    <div class="cbt-detail-progress-label">
                        <strong>${answeredQuestions} soal terjawab</strong>
                        <span>${Math.max(0, totalQuestions - answeredQuestions)} soal belum terjawab</span>
                    </div>
                </div>

                <div class="cbt-detail-answer-stats">
                    <div>
                        <small>Jawaban Pilihan Ganda</small>
                        <strong>${answerSummary.mcq} soal</strong>
                    </div>
                    <div>
                        <small>Soal Esai</small>
                        <strong>${answerSummary.essay} soal</strong>
                    </div>
                    <div>
                        <small>Jawaban Belum Terisi</small>
                        <strong>${answerSummary.unanswered} soal</strong>
                    </div>
                </div>
            </section>

            <div class="cbt-detail-main-grid">

                <section class="cbt-detail-panel">
                    <div class="cbt-detail-panel-heading">
                        <h2>Waktu dan Koneksi</h2>
                        <span>SESI</span>
                    </div>

                    <div class="cbt-detail-info-list">
                        <div><small>Waktu Mulai</small><strong>${escapeHTML(formatDateTime(participant.started_at))}</strong></div>
                        <div><small>Batas Akhir</small><strong>${escapeHTML(formatDateTime(participant.deadline_at))}</strong></div>
                        <div><small>Waktu Pengumpulan</small><strong>${escapeHTML(formatDateTime(participant.submitted_at))}</strong></div>
                        <div><small>Heartbeat Terakhir</small><strong>${escapeHTML(formatDateTime(participant.last_seen))}</strong></div>
                        <div><small>Status Koneksi</small><strong class="cbt-detail-connection ${connection.className}">${escapeHTML(connection.label)}</strong></div>
                    </div>
                </section>

                <section class="cbt-detail-panel">
                    <div class="cbt-detail-panel-heading">
                        <h2>Status Jawaban</h2>
                        <span>PENGUMPULAN</span>
                    </div>

                    <div class="cbt-detail-submission">
                        <div class="cbt-detail-submission-icon">
                            ${participant.submitted_at ? '✓' : '◷'}
                        </div>
                        <div>
                            <strong>${participant.submitted_at ? 'Jawaban telah dikumpulkan' : 'Jawaban belum dikumpulkan'}</strong>
                            <p>${participant.submitted_at
                                ? 'Server mencatat waktu pengumpulan jawaban.'
                                : 'Peserta belum memiliki catatan pengumpulan akhir.'}</p>
                        </div>
                    </div>
                    <p class="cbt-detail-security-note">
                        Jawaban lengkap dan kunci jawaban tidak ditampilkan pada halaman proktor ini.
                        Pemeriksaan jawaban dilakukan melalui proses backend yang berwenang.
                    </p>
                </section>

            </div>

            <section class="cbt-detail-panel" id="cbt-detail-violations">
                <div class="cbt-detail-panel-heading">
                    <h2>Riwayat Pelanggaran</h2>
                    <span>${violations.length} CATATAN</span>
                </div>

                ${violations.length ? `
                    <div class="cbt-detail-timeline">
                        ${violations.map(renderViolation).join('')}
                    </div>
                ` : `
                    <div class="cbt-detail-no-violations">
                        <span>✓</span>
                        <strong>Belum ada catatan pelanggaran</strong>
                        <p>Tidak ada catatan yang dikirim untuk sesi ini.</p>
                    </div>
                `}
            </section>

            <footer class="cbt-detail-footer">
                <span>CBT ASTS • SMK Muhammadiyah 3 Wates</span>
                <span>Data diperoleh dari layanan monitoring server.</span>
            </footer>

        </section>
    `;

    attachEvents();
};

const attachEvents = () => {
    const { target } = detailState;

    target.querySelectorAll('[data-action]').forEach(button => {
        button.addEventListener('click', async () => {
            const action = button.dataset.action;

            try {
                if (action === 'back') {
                    detailState.onBack?.();
                }

                if (action === 'refresh') {
                    await detailState.onRefresh?.();
                }

                if (action === 'violations') {
                    target.querySelector('#cbt-detail-violations')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }

                if (action === 'recover' && detailState.participant?.session_id) {
                    const deadline = detailState.participant.deadline_at ? new Date(detailState.participant.deadline_at).getTime() : 0;
                    const deadlineExpired = !deadline || deadline <= Date.now();
                    let extensionMinutes = 0;
                    if (deadlineExpired) {
                        const rawMinutes = window.prompt('Waktu ujian telah habis. Masukkan waktu tambahan (1–120 menit):', '15');
                        if (rawMinutes === null) return;
                        extensionMinutes = Number(rawMinutes);
                        if (!Number.isInteger(extensionMinutes) || extensionMinutes < 1 || extensionMinutes > 120) {
                            window.alert('Waktu tambahan harus berupa bilangan bulat antara 1 sampai 120 menit.');
                            return;
                        }
                    }
                    const note = window.prompt('Catatan pemeriksaan proktor (wajib):', 'Peserta telah diperiksa dan diizinkan melanjutkan ujian.');
                    if (note === null) return;
                    if (!note.trim()) {
                        window.alert('Catatan pemeriksaan wajib diisi.');
                        return;
                    }
                    const confirmed = window.confirm(
                        `Pulihkan sesi peserta? ${deadlineExpired ? `Batas waktu baru akan diberikan selama ${extensionMinutes} menit sejak pemulihan.` : 'Batas waktu ujian tetap dipertahankan.'} Riwayat dan jumlah pelanggaran tidak dihapus.`
                    );
                    if (!confirmed) return;
                    button.disabled = true;
                    button.textContent = 'Memulihkan...';
                    await detailState.onRecover?.(detailState.participant.session_id, note, extensionMinutes);
                }
            } catch (error) {
                console.error('Detail peserta error:', error);
            }
        });
    });
};

/**
 * Render detail peserta.
 *
 * participant:
 * {
 *   student_id, session_id, student_name, nis, class_name, major,
 *   exam_title, subject_name, teacher_name, duration_minutes,
 *   status, connection_status, started_at, deadline_at,
 *   submitted_at, last_seen, remaining_seconds, progress,
 *   total_questions, answered_questions, violation_count
 * }
 *
 * violations:
 * [{ violation_type, description, created_at }]
 *
 * answers:
 * [{ question_type, is_answered }]
 */
export function renderDetailPeserta(target, {
    participant = null,
    violations = [],
    answers = [],
    loading = false,
    onBack,
    onRefresh,
    onRecover
} = {}) {
    const element = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!element) {
        console.error('Detail Peserta: target tidak ditemukan.');
        return;
    }

    detailState = {
        target: element,
        participant,
        violations,
        answers,
        loading,
        onBack,
        onRefresh,
        onRecover
    };

    renderDetail();
}

/**
 * Memperbarui detail peserta.
 */
export function updateDetailPeserta({
    participant,
    violations,
    answers,
    loading
} = {}) {
    if (!detailState) return;

    if (participant !== undefined) detailState.participant = participant;
    if (violations !== undefined) detailState.violations = violations;
    if (answers !== undefined) detailState.answers = answers;
    if (loading !== undefined) detailState.loading = loading;

    renderDetail();
}

/**
 * Membersihkan halaman detail.
 */
export function destroyDetailPeserta() {
    if (detailState?.target) {
        detailState.target.innerHTML = '';
    }

    detailState = null;
}
