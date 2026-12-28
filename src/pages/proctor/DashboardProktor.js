/**
 * CBT ASTS - Dashboard Proktor
 * SMK Muhammadiyah 3 Wates
 *
 * Fungsi:
 * - Menampilkan ringkasan kondisi ujian.
 * - Menampilkan status peserta.
 * - Menampilkan aktivitas dan pelanggaran terbaru.
 * - Menyediakan navigasi ke halaman monitoring.
 *
 * Data dan aksi disediakan melalui callbacks dari aplikasi utama.
 */

let dashboardState = null;

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
}[char]));

const formatNumber = value =>
    new Intl.NumberFormat('id-ID').format(Number(value) || 0);

const formatDateTime = value => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

const getViolationLabel = type => {
    const labels = {
        tab_switch: 'Berpindah tab',
        window_blur: 'Keluar dari jendela ujian',
        fullscreen_exit: 'Keluar dari layar penuh',
        page_hidden: 'Halaman tidak aktif',
        disconnect: 'Koneksi terputus',
        reconnect: 'Koneksi tersambung kembali',
        manual: 'Pelanggaran manual'
    };

    return labels[type] || type || 'Aktivitas lainnya';
};

const getStatusInfo = status => {
    const statuses = {
        active: { label: 'Mengerjakan', className: 'active' },
        in_progress: { label: 'Mengerjakan', className: 'active' },
        submitted: { label: 'Selesai', className: 'completed' },
        completed: { label: 'Selesai', className: 'completed' },
        disconnected: { label: 'Terputus', className: 'disconnected' },
        not_started: { label: 'Belum mulai', className: 'waiting' },
        waiting: { label: 'Menunggu', className: 'waiting' },
        violation: { label: 'Pelanggaran', className: 'warning' }
    };

    return statuses[status] || {
        label: status || 'Tidak diketahui',
        className: 'waiting'
    };
};

const getStats = stats => {
    const total = Number(stats.totalParticipants) || 0;
    const active = Number(stats.activeParticipants) || 0;
    const completed = Number(stats.completedParticipants) || 0;
    const disconnected = Number(stats.disconnectedParticipants) || 0;
    const violations = Number(stats.totalViolations) || 0;

    return { total, active, completed, disconnected, violations };
};

const renderStatCard = (icon, label, value, color, description) => `
    <article class="cbt-proctor-stat-card ${color}">
        <div class="cbt-proctor-stat-top">
            <span class="cbt-proctor-stat-icon">${icon}</span>
            <span class="cbt-proctor-stat-label">${escapeHTML(label)}</span>
        </div>
        <div class="cbt-proctor-stat-value">${formatNumber(value)}</div>
        <div class="cbt-proctor-stat-description">${escapeHTML(description)}</div>
    </article>
`;

const renderViolation = violation => `
    <div class="cbt-proctor-activity-item">
        <div class="cbt-proctor-activity-icon warning">!</div>
        <div class="cbt-proctor-activity-content">
            <div class="cbt-proctor-activity-title">
                ${escapeHTML(violation.student_name || 'Peserta tidak diketahui')}
            </div>
            <div class="cbt-proctor-activity-description">
                ${escapeHTML(getViolationLabel(violation.violation_type))}
                ${violation.exam_title ? ` • ${escapeHTML(violation.exam_title)}` : ''}
            </div>
            <div class="cbt-proctor-activity-time">
                ${escapeHTML(formatDateTime(violation.created_at))}
            </div>
        </div>
        <button
            class="cbt-proctor-small-button"
            data-action="detail"
            data-id="${escapeHTML(violation.student_id || violation.session_id || '')}"
            type="button"
        >Detail</button>
    </div>
`;

const renderParticipant = participant => {
    const status = getStatusInfo(participant.status);

    return `
        <tr>
            <td>
                <div class="cbt-proctor-participant-name">
                    ${escapeHTML(participant.student_name || '-')}
                </div>
                <div class="cbt-proctor-participant-sub">
                    ${escapeHTML(participant.nis || '-')}
                </div>
            </td>
            <td>${escapeHTML(participant.class_name || '-')}</td>
            <td>${escapeHTML(participant.exam_title || '-')}</td>
            <td>
                <span class="cbt-proctor-status ${status.className}">
                    ${escapeHTML(status.label)}
                </span>
            </td>
            <td>${formatNumber(participant.violation_count)}</td>
            <td>
                <button
                    class="cbt-proctor-small-button"
                    data-action="detail"
                    data-id="${escapeHTML(participant.student_id || participant.session_id || '')}"
                    type="button"
                >Lihat</button>
            </td>
        </tr>
    `;
};

const renderDashboard = () => {
    const {
        target,
        stats,
        activities,
        participants,
        loading
    } = dashboardState;

    const summary = getStats(stats);

    target.innerHTML = `
        <section class="cbt-proctor-dashboard">

            <div class="cbt-proctor-heading">
                <div>
                    <div class="cbt-proctor-eyebrow">PUSAT KENDALI ASESMEN</div>
                    <h1>Dashboard Proktor</h1>
                    <p>Pantau aktivitas peserta dan kondisi pelaksanaan ujian secara terpusat.</p>
                </div>

                <div class="cbt-proctor-heading-actions">
                    <button class="cbt-proctor-button secondary"
                        data-action="refresh" type="button">
                        ↻ Perbarui Data
                    </button>
                    <button class="cbt-proctor-button primary"
                        data-action="monitoring" type="button">
                        Pantau Peserta →
                    </button>
                    <button class="cbt-proctor-button secondary"
                        data-action="logout" type="button">
                        Keluar
                    </button>
                </div>
            </div>

            <div class="cbt-proctor-session-banner">
                <div class="cbt-proctor-session-indicator"></div>
                <div>
                    <strong>Monitoring asesmen</strong>
                    <span>Data yang ditampilkan mengikuti pembaruan dari server.</span>
                </div>
                <div class="cbt-proctor-session-date">
                    ${escapeHTML(new Date().toLocaleDateString('id-ID', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric'
                    }))}
                </div>
            </div>

            <div class="cbt-proctor-stat-grid">
                ${renderStatCard('👥', 'Total Peserta', summary.total, 'blue', 'Peserta terdaftar pada ujian')}
                ${renderStatCard('✍️', 'Sedang Mengerjakan', summary.active, 'green', 'Sesi ujian aktif')}
                ${renderStatCard('✓', 'Sudah Selesai', summary.completed, 'purple', 'Jawaban telah dikumpulkan')}
                ${renderStatCard('⌁', 'Koneksi Terputus', summary.disconnected, 'orange', 'Perlu diperiksa proktor')}
                ${renderStatCard('⚠', 'Total Pelanggaran', summary.violations, 'red', 'Catatan aktivitas peserta')}
            </div>

            <div class="cbt-proctor-overview-grid">

                <section class="cbt-proctor-panel">
                    <div class="cbt-proctor-panel-heading">
                        <div>
                            <h2>Ringkasan Peserta</h2>
                            <p>Komposisi status peserta ujian</p>
                        </div>
                        <button class="cbt-proctor-text-button"
                            data-action="monitoring" type="button">
                            Lihat semua →
                        </button>
                    </div>

                    <div class="cbt-proctor-progress-list">
                        <div class="cbt-proctor-progress-item">
                            <div class="cbt-proctor-progress-label">
                                <span>Sedang mengerjakan</span>
                                <strong>${formatNumber(summary.active)}</strong>
                            </div>
                            <div class="cbt-proctor-progress-track">
                                <div class="cbt-proctor-progress-fill green"
                                    style="width:${summary.total ? Math.min(100, summary.active / summary.total * 100) : 0}%"></div>
                            </div>
                        </div>

                        <div class="cbt-proctor-progress-item">
                            <div class="cbt-proctor-progress-label">
                                <span>Sudah selesai</span>
                                <strong>${formatNumber(summary.completed)}</strong>
                            </div>
                            <div class="cbt-proctor-progress-track">
                                <div class="cbt-proctor-progress-fill purple"
                                    style="width:${summary.total ? Math.min(100, summary.completed / summary.total * 100) : 0}%"></div>
                            </div>
                        </div>

                        <div class="cbt-proctor-progress-item">
                            <div class="cbt-proctor-progress-label">
                                <span>Koneksi terputus</span>
                                <strong>${formatNumber(summary.disconnected)}</strong>
                            </div>
                            <div class="cbt-proctor-progress-track">
                                <div class="cbt-proctor-progress-fill orange"
                                    style="width:${summary.total ? Math.min(100, summary.disconnected / summary.total * 100) : 0}%"></div>
                            </div>
                        </div>
                    </div>

                    <div class="cbt-proctor-overview-note">
                        Persentase dihitung dari total peserta yang disediakan oleh server.
                    </div>
                </section>

                <section class="cbt-proctor-panel">
                    <div class="cbt-proctor-panel-heading">
                        <div>
                            <h2>Akses Cepat</h2>
                            <p>Fitur utama pengawasan ujian</p>
                        </div>
                    </div>

                    <div class="cbt-proctor-shortcuts">
                        <button class="cbt-proctor-shortcut"
                            data-action="monitoring" type="button">
                            <span class="shortcut-icon blue">👥</span>
                            <span><strong>Monitoring Peserta</strong><small>Pantau status seluruh peserta</small></span>
                            <span class="shortcut-arrow">→</span>
                        </button>

                        <button class="cbt-proctor-shortcut"
                            data-action="violations" type="button">
                            <span class="shortcut-icon red">⚠</span>
                            <span><strong>Riwayat Pelanggaran</strong><small>Periksa catatan pelanggaran</small></span>
                            <span class="shortcut-arrow">→</span>
                        </button>

                        <button class="cbt-proctor-shortcut"
                            data-action="detail-list" type="button">
                            <span class="shortcut-icon purple">▤</span>
                            <span><strong>Detail Peserta</strong><small>Lihat informasi sesi peserta</small></span>
                            <span class="shortcut-arrow">→</span>
                        </button>
                    </div>
                </section>

            </div>

            <section class="cbt-proctor-panel cbt-proctor-participant-panel">
                <div class="cbt-proctor-panel-heading">
                    <div>
                        <h2>Peserta Terbaru</h2>
                        <p>Ringkasan sesi peserta yang diterima dari server</p>
                    </div>
                    <button class="cbt-proctor-text-button"
                        data-action="monitoring" type="button">
                        Buka monitoring →
                    </button>
                </div>

                ${loading ? `
                    <div class="cbt-proctor-empty">
                        <div class="cbt-proctor-loader"></div>
                        <p>Memuat data peserta...</p>
                    </div>
                ` : participants.length ? `
                    <div class="cbt-proctor-table-wrap">
                        <table class="cbt-proctor-table">
                            <thead>
                                <tr>
                                    <th>Nama Peserta</th>
                                    <th>Kelas</th>
                                    <th>Ujian</th>
                                    <th>Status</th>
                                    <th>Pelanggaran</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${participants.slice(0, 8).map(renderParticipant).join('')}
                            </tbody>
                        </table>
                    </div>
                ` : `
                    <div class="cbt-proctor-empty">
                        <div class="empty-icon">👥</div>
                        <strong>Belum ada data peserta</strong>
                        <p>Data akan ditampilkan setelah tersedia dari server.</p>
                    </div>
                `}
            </section>

            <section class="cbt-proctor-panel cbt-proctor-activity-panel">
                <div class="cbt-proctor-panel-heading">
                    <div>
                        <h2>Aktivitas dan Pelanggaran Terbaru</h2>
                        <p>Catatan aktivitas yang dilaporkan sistem</p>
                    </div>
                    <button class="cbt-proctor-text-button"
                        data-action="violations" type="button">
                        Lihat riwayat →
                    </button>
                </div>

                ${activities.length ? `
                    <div class="cbt-proctor-activity-list">
                        ${activities.slice(0, 6).map(renderViolation).join('')}
                    </div>
                ` : `
                    <div class="cbt-proctor-empty compact">
                        <div class="empty-icon">✓</div>
                        <strong>Belum ada aktivitas pelanggaran</strong>
                        <p>Catatan baru akan muncul ketika tersedia dari server.</p>
                    </div>
                `}
            </section>

            <div class="cbt-proctor-footer-note">
                <span>CBT ASTS</span>
                <span>SMK Muhammadiyah 3 Wates • Tahun Pelajaran 2026/2027</span>
            </div>

        </section>
    `;

    attachEvents();
};

const attachEvents = () => {
    const { target } = dashboardState;

    target.querySelectorAll('[data-action]').forEach(button => {
        button.addEventListener('click', async () => {
            const action = button.dataset.action;
            const id = button.dataset.id;

            try {
                switch (action) {
                    case 'refresh':
                        await dashboardState.onRefresh?.();
                        break;
                    case 'logout':
                        if (typeof dashboardState.onLogout === 'function') {
                            if (window.confirm('Apakah Anda yakin ingin keluar dari akun proktor?')) {
                                await dashboardState.onLogout();
                            }
                        }
                        break;
                    case 'monitoring':
                        dashboardState.onNavigate?.('monitoring-peserta');
                        break;
                    case 'violations':
                        dashboardState.onNavigate?.('riwayat-pelanggaran');
                        break;
                    case 'detail-list':
                        dashboardState.onNavigate?.('detail-peserta');
                        break;
                    case 'detail':
                        if (id) dashboardState.onNavigate?.('detail-peserta', id);
                        break;
                }
            } catch (error) {
                console.error('Proctor dashboard action error:', error);
            }
        });
    });
};

/**
 * Render dashboard proktor.
 *
 * @param {HTMLElement|string} target
 * @param {Object} options
 */
export function renderDashboardProktor(target, {
    stats = {},
    activities = [],
    participants = [],
    loading = false,
    onNavigate,
    onRefresh,
    onLogout
} = {}) {
    const element = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!element) {
        console.error('Dashboard Proktor: target tidak ditemukan.');
        return;
    }

    dashboardState = {
        target: element,
        stats,
        activities,
        participants,
        loading,
        onNavigate,
        onRefresh,
        onLogout
    };

    renderDashboard();
}

/**
 * Memperbarui data dashboard tanpa membuat halaman baru.
 */
export function updateDashboardProktor({
    stats,
    activities,
    participants,
    loading
} = {}) {
    if (!dashboardState) return;

    if (stats !== undefined) dashboardState.stats = stats;
    if (activities !== undefined) dashboardState.activities = activities;
    if (participants !== undefined) dashboardState.participants = participants;
    if (loading !== undefined) dashboardState.loading = loading;

    renderDashboard();
}

/**
 * Membersihkan halaman dashboard.
 */
export function destroyDashboardProktor() {
    if (dashboardState?.target) {
        dashboardState.target.innerHTML = '';
    }

    dashboardState = null;
}
