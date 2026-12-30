/**
 * CBT ASTS - Monitoring Peserta
 * SMK Muhammadiyah 3 Wates
 *
 * Fitur:
 * - Monitoring seluruh peserta ujian.
 * - Pencarian nama dan NIS.
 * - Filter kelas dan status.
 * - Informasi progres pengerjaan.
 * - Status koneksi peserta.
 * - Jumlah pelanggaran.
 * - Detail sesi peserta.
 */

let monitoringState = null;

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
}[char]));

const numberFormat = value =>
    new Intl.NumberFormat('id-ID').format(Number(value) || 0);

const dateFormat = value => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
    });
};

const statusMap = {
    started: { label: 'Mengerjakan', className: 'active' },
    active: { label: 'Mengerjakan', className: 'active' },
    in_progress: { label: 'Mengerjakan', className: 'active' },
    locked: { label: 'Terkunci', className: 'violation' },
    submitted: { label: 'Sudah Submit', className: 'completed' },
    auto_submitted: { label: 'Auto Submit', className: 'completed' },
    completed: { label: 'Selesai', className: 'completed' },
    disconnected: { label: 'Terputus', className: 'disconnected' },
    waiting: { label: 'Belum Mengerjakan', className: 'waiting' },
    not_started: { label: 'Belum Mengerjakan', className: 'waiting' },
    violation: { label: 'Pelanggaran', className: 'violation' },
    expired: { label: 'Waktu Habis', className: 'expired' }
};

const getStatus = status => statusMap[status] || {
    label: status || 'Tidak diketahui',
    className: 'waiting'
};

const getConnection = participant => {
    if (participant.connection_status === 'offline') {
        return { label: 'Offline', className: 'offline' };
    }

    if (participant.connection_status === 'online') {
        return { label: 'Online', className: 'online' };
    }

    if (participant.status === 'disconnected') {
        return { label: 'Offline', className: 'offline' };
    }

    return { label: 'Belum diketahui', className: 'unknown' };
};

const getProgress = participant => {
    const explicit = Number(participant.progress);

    if (Number.isFinite(explicit)) {
        return Math.max(0, Math.min(100, explicit));
    }

    const total = Number(participant.total_questions) || 0;
    const answered = Number(participant.answered_questions) || 0;

    if (!total) return 0;

    return Math.max(0, Math.min(100, answered / total * 100));
};

const getClasses = participants => {
    return [...new Set(
        participants
            .map(item => item.class_name)
            .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'id'));
};

const getFilteredParticipants = () => {
    const { participants, search, classFilter, statusFilter } = monitoringState;

    return participants.filter(item => {
        const keyword = search.trim().toLowerCase();

        const matchesSearch = !keyword ||
            String(item.student_name || '').toLowerCase().includes(keyword) ||
            String(item.nis || '').toLowerCase().includes(keyword) ||
            String(item.exam_title || '').toLowerCase().includes(keyword);

        const matchesClass = classFilter === 'all' ||
            item.class_name === classFilter;

        const matchesStatus = statusFilter === 'all' ||
            (statusFilter === 'disconnected'
                ? item.status === 'disconnected' || item.connection_status === 'offline'
                : statusFilter === 'waiting'
                    ? ['waiting', 'not_started'].includes(item.status)
                    : item.status === statusFilter);

        return matchesSearch && matchesClass && matchesStatus;
    });
};

const renderSummary = participants => {
    const total = participants.length;

    const active = participants.filter(item =>
        ['started', 'active', 'in_progress'].includes(item.status)
    ).length;

    const completed = participants.filter(item =>
        ['completed', 'submitted', 'auto_submitted'].includes(item.status)
    ).length;

    const disconnected = participants.filter(item =>
        item.status === 'disconnected' ||
        item.connection_status === 'offline'
    ).length;

    const violations = participants.reduce(
        (sum, item) => sum + (Number(item.violation_count) || 0),
        0
    );

    return `
        <div class="cbt-monitor-summary">
            <div class="cbt-monitor-summary-card">
                <span class="summary-icon blue">👥</span>
                <div><small>Total Peserta</small><strong>${numberFormat(total)}</strong></div>
            </div>
            <div class="cbt-monitor-summary-card">
                <span class="summary-icon green">✍️</span>
                <div><small>Mengerjakan</small><strong>${numberFormat(active)}</strong></div>
            </div>
            <div class="cbt-monitor-summary-card">
                <span class="summary-icon purple">✓</span>
                <div><small>Selesai</small><strong>${numberFormat(completed)}</strong></div>
            </div>
            <div class="cbt-monitor-summary-card">
                <span class="summary-icon orange">⌁</span>
                <div><small>Terputus</small><strong>${numberFormat(disconnected)}</strong></div>
            </div>
            <div class="cbt-monitor-summary-card">
                <span class="summary-icon red">⚠</span>
                <div><small>Pelanggaran</small><strong>${numberFormat(violations)}</strong></div>
            </div>
        </div>
    `;
};

const renderParticipantRow = participant => {
    const status = getStatus(participant.status);
    const connection = getConnection(participant);
    const progress = getProgress(participant);
    const violationCount = Number(participant.violation_count) || 0;

    return `
        <tr>
            <td>
                <div class="cbt-monitor-student">
                    <div class="cbt-monitor-avatar">
                        ${escapeHTML((participant.student_name || '?').trim().charAt(0).toUpperCase())}
                    </div>
                    <div>
                        <strong>${escapeHTML(participant.student_name || '-')}</strong>
                        <small>${escapeHTML(participant.nis || '-')}</small>
                    </div>
                </div>
            </td>
            <td>${escapeHTML(participant.class_name || '-')}</td>
            <td>
                <div class="cbt-monitor-exam-name">
                    ${escapeHTML(participant.exam_title || '-')}
                </div>
                <small class="cbt-monitor-muted">
                    ${escapeHTML(participant.subject_name || '')}
                </small>
            </td>
            <td>
                <span class="cbt-monitor-status ${status.className}">
                    ${escapeHTML(status.label)}
                </span>
            </td>
            <td>
                <div class="cbt-monitor-progress">
                    <div class="cbt-monitor-progress-text">
                        <strong>${Math.round(progress)}%</strong>
                        <small>${numberFormat(participant.answered_questions)} / ${numberFormat(participant.total_questions)}</small>
                    </div>
                    <div class="cbt-monitor-progress-track">
                        <div style="width:${progress}%"></div>
                    </div>
                </div>
            </td>
            <td>
                <span class="cbt-monitor-connection ${connection.className}">
                    <i></i>${escapeHTML(connection.label)}
                </span>
            </td>
            <td>
                <span class="cbt-monitor-violation ${violationCount > 0 ? 'has-violation' : ''}">
                    ${violationCount}
                </span>
            </td>
            <td>
                ${participant.session_id ? `
                    <button class="cbt-monitor-detail-button"
                        data-action="detail"
                        data-id="${escapeHTML(participant.session_id)}"
                        type="button">Detail</button>
                ` : '<span class="cbt-monitor-muted">Belum mulai</span>'}
            </td>
        </tr>
    `;
};

const renderMobileCard = participant => {
    const status = getStatus(participant.status);
    const connection = getConnection(participant);
    const progress = getProgress(participant);
    const violationCount = Number(participant.violation_count) || 0;

    return `
        <article class="cbt-monitor-mobile-card">
            <div class="cbt-monitor-mobile-top">
                <div class="cbt-monitor-student">
                    <div class="cbt-monitor-avatar">
                        ${escapeHTML((participant.student_name || '?').trim().charAt(0).toUpperCase())}
                    </div>
                    <div>
                        <strong>${escapeHTML(participant.student_name || '-')}</strong>
                        <small>${escapeHTML(participant.nis || '-')}</small>
                    </div>
                </div>
                <span class="cbt-monitor-status ${status.className}">
                    ${escapeHTML(status.label)}
                </span>
            </div>

            <div class="cbt-monitor-mobile-info">
                <div><small>Kelas</small><strong>${escapeHTML(participant.class_name || '-')}</strong></div>
                <div><small>Mata Pelajaran</small><strong>${escapeHTML(participant.subject_name || '-')}</strong></div>
                <div><small>Koneksi</small><strong class="cbt-monitor-connection ${connection.className}"><i></i>${escapeHTML(connection.label)}</strong></div>
                <div><small>Pelanggaran</small><strong>${violationCount} kali</strong></div>
            </div>

            <div class="cbt-monitor-progress">
                <div class="cbt-monitor-progress-text">
                    <strong>Progres ${Math.round(progress)}%</strong>
                    <small>${numberFormat(participant.answered_questions)} / ${numberFormat(participant.total_questions)} soal</small>
                </div>
                <div class="cbt-monitor-progress-track">
                    <div style="width:${progress}%"></div>
                </div>
            </div>

            ${participant.session_id ? `
                <button class="cbt-monitor-detail-button full"
                    data-action="detail"
                    data-id="${escapeHTML(participant.session_id)}"
                    type="button">Lihat Detail Peserta</button>
            ` : '<div class="cbt-monitor-muted">Peserta belum memulai ujian.</div>'}
        </article>
    `;
};

const renderPage = () => {
    const { target, loading, lastUpdated } = monitoringState;
    const filtered = getFilteredParticipants();
    const classes = getClasses(monitoringState.participants);

    target.innerHTML = `
        <section class="cbt-monitor-page">

            <header class="cbt-monitor-heading">
                <div>
                    <div class="cbt-monitor-eyebrow">PENGAWASAN ASESMEN</div>
                    <h1>Monitoring Peserta</h1>
                    <p>Pantau aktivitas, progres, koneksi, dan pelanggaran peserta ujian.</p>
                </div>
                <div class="cbt-monitor-heading-actions">
                    <button class="cbt-monitor-button secondary"
                        data-action="back" type="button">← Dashboard</button>
                    <button class="cbt-monitor-button primary"
                        data-action="refresh" type="button">↻ Perbarui</button>
                </div>
            </header>

            ${renderSummary(monitoringState.participants)}

            <section class="cbt-monitor-panel">
                <div class="cbt-monitor-toolbar">
                    <div>
                        <h2>Daftar Peserta Ujian</h2>
                        <p>Menampilkan ${numberFormat(filtered.length)} dari ${numberFormat(monitoringState.participants.length)} peserta</p>
                    </div>
                    <div class="cbt-monitor-updated">
                        Pembaruan terakhir: ${escapeHTML(dateFormat(lastUpdated))}
                    </div>
                </div>

                <div class="cbt-monitor-filters">
                    <div class="cbt-monitor-search">
                        <span>⌕</span>
                        <input type="search"
                            id="cbt-monitor-search"
                            placeholder="Cari nama, NIS, atau ujian..."
                            value="${escapeHTML(monitoringState.search)}">
                    </div>

                    <select id="cbt-monitor-class">
                        <option value="all">Semua Kelas</option>
                        ${classes.map(name => `
                            <option value="${escapeHTML(name)}"
                                ${monitoringState.classFilter === name ? 'selected' : ''}>
                                ${escapeHTML(name)}
                            </option>
                        `).join('')}
                    </select>

                    <select id="cbt-monitor-status">
                        <option value="all">Semua Status</option>
                        <option value="started" ${monitoringState.statusFilter === 'started' ? 'selected' : ''}>Mengerjakan</option>
                        <option value="locked" ${monitoringState.statusFilter === 'locked' ? 'selected' : ''}>Terkunci</option>
                        <option value="submitted" ${monitoringState.statusFilter === 'submitted' ? 'selected' : ''}>Sudah Submit</option>
                        <option value="auto_submitted" ${monitoringState.statusFilter === 'auto_submitted' ? 'selected' : ''}>Auto Submit</option>
                        <option value="disconnected" ${monitoringState.statusFilter === 'disconnected' ? 'selected' : ''}>Terputus</option>
                        <option value="waiting" ${monitoringState.statusFilter === 'waiting' ? 'selected' : ''}>Belum Mengerjakan</option>
                    </select>
                </div>

                ${loading ? `
                    <div class="cbt-monitor-empty">
                        <div class="cbt-monitor-loader"></div>
                        <p>Memuat data peserta...</p>
                    </div>
                ` : filtered.length ? `
                    <div class="cbt-monitor-table-wrap">
                        <table class="cbt-monitor-table">
                            <thead>
                                <tr>
                                    <th>Peserta</th>
                                    <th>Kelas</th>
                                    <th>Ujian</th>
                                    <th>Status</th>
                                    <th>Progres</th>
                                    <th>Koneksi</th>
                                    <th>Pelanggaran</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${filtered.map(renderParticipantRow).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div class="cbt-monitor-mobile-list">
                        ${filtered.map(renderMobileCard).join('')}
                    </div>
                ` : `
                    <div class="cbt-monitor-empty">
                        <div class="empty-icon">🔎</div>
                        <strong>Peserta tidak ditemukan</strong>
                        <p>Coba ubah kata kunci atau filter pencarian.</p>
                    </div>
                `}
            </section>

            <div class="cbt-monitor-footer">
                <span>CBT ASTS • SMK Muhammadiyah 3 Wates</span>
                <span>Data monitoring bersumber dari server.</span>
            </div>
        </section>
    `;

    attachEvents();
};

const attachEvents = () => {
    const { target } = monitoringState;

    const searchInput = target.querySelector('#cbt-monitor-search');
    const classSelect = target.querySelector('#cbt-monitor-class');
    const statusSelect = target.querySelector('#cbt-monitor-status');

    searchInput?.addEventListener('input', event => {
        monitoringState.search = event.target.value;
        const cursor = event.target.selectionStart;
        renderPage();

        const newInput = target.querySelector('#cbt-monitor-search');
        newInput?.focus();
        newInput?.setSelectionRange(cursor, cursor);
    });

    classSelect?.addEventListener('change', event => {
        monitoringState.classFilter = event.target.value;
        renderPage();
    });

    statusSelect?.addEventListener('change', event => {
        monitoringState.statusFilter = event.target.value;
        renderPage();
    });

    target.querySelectorAll('[data-action]').forEach(button => {
        button.addEventListener('click', async () => {
            const action = button.dataset.action;
            const id = button.dataset.id;

            try {
                if (action === 'refresh') {
                    await monitoringState.onRefresh?.();
                }

                if (action === 'back') {
                    monitoringState.onBack?.();
                }

                if (action === 'detail' && id) {
                    monitoringState.onDetail?.(id);
                }
            } catch (error) {
                console.error('Monitoring peserta error:', error);
            }
        });
    });
};

/**
 * Render halaman monitoring peserta.
 *
 * Data peserta yang disarankan:
 * {
 *   student_id, session_id, student_name, nis, class_name,
 *   exam_title, subject_name, status, connection_status,
 *   progress, answered_questions, total_questions,
 *   violation_count, last_seen
 * }
 */
export function renderMonitoringPeserta(target, {
    participants = [],
    loading = false,
    lastUpdated = new Date(),
    onRefresh,
    onBack,
    onDetail
} = {}) {
    const element = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!element) {
        console.error('Monitoring Peserta: target tidak ditemukan.');
        return;
    }

    monitoringState = {
        target: element,
        participants,
        loading,
        lastUpdated,
        search: '',
        classFilter: 'all',
        statusFilter: 'all',
        onRefresh,
        onBack,
        onDetail
    };

    renderPage();
}

/**
 * Memperbarui daftar peserta.
 */
export function updateMonitoringPeserta({
    participants,
    loading,
    lastUpdated
} = {}) {
    if (!monitoringState) return;

    if (participants !== undefined) {
        monitoringState.participants = participants;
    }

    if (loading !== undefined) {
        monitoringState.loading = loading;
    }

    if (lastUpdated !== undefined) {
        monitoringState.lastUpdated = lastUpdated;
    }

    renderPage();
}

/**
 * Membersihkan halaman.
 */
export function destroyMonitoringPeserta() {
    if (monitoringState?.target) {
        monitoringState.target.innerHTML = '';
    }

    monitoringState = null;
}
