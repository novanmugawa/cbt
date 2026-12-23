
/**
 * Dashboard Guru
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Props:
 * - stats: { totalExams, totalParticipants, pendingEssays, completedExams }
 * - exams: daftar ujian yang ditangani guru
 * - pendingGrading: daftar pekerjaan koreksi esai
 * - loading: status pemuatan
 * - onNavigate: navigasi ke halaman lain
 * - onRefresh: muat ulang data
 * - onLogout: keluar dari akun
 */

const escapeHTML = (value = '') => {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
};

const formatNumber = value =>
    new Intl.NumberFormat('id-ID').format(Number(value) || 0);

const formatDate = value => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
};

const statusLabel = status => {
    const labels = {
        draft: 'Draft',
        scheduled: 'Terjadwal',
        ongoing: 'Berlangsung',
        active: 'Berlangsung',
        completed: 'Selesai',
        published: 'Dipublikasikan',
        cancelled: 'Dibatalkan'
    };

    return labels[status] || status || 'Belum ditentukan';
};

const statusClass = status => {
    const classes = {
        draft: 'draft',
        scheduled: 'scheduled',
        ongoing: 'ongoing',
        active: 'ongoing',
        completed: 'completed',
        published: 'published',
        cancelled: 'cancelled'
    };

    return classes[status] || 'default';
};

export function renderDashboardGuru(target, {
    teacher = {},
    stats = {},
    exams = [],
    pendingGrading = [],
    loading = false,
    onNavigate = () => {},
    onRefresh = () => {},
    onLogout = () => {}
} = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Dashboard Guru: target tidak ditemukan.');
        return null;
    }

    const safeStats = {
        totalExams: Number(stats.totalExams) || 0,
        totalParticipants: Number(stats.totalParticipants) || 0,
        pendingEssays: Number(stats.pendingEssays) || 0,
        completedExams: Number(stats.completedExams) || 0
    };

    const examRows = Array.isArray(exams) ? exams : [];
    const gradingRows = Array.isArray(pendingGrading)
        ? pendingGrading
        : [];

    const examHTML = examRows.length
        ? examRows.slice(0, 6).map(exam => `
            <tr>
                <td>
                    <div class="cbt-guru-exam-title">
                        ${escapeHTML(exam.title || exam.name || 'Ujian')}
                    </div>
                    <small>${escapeHTML(exam.subject_name || '-')}</small>
                </td>
                <td>${escapeHTML(exam.class_names || exam.class_name || '-')}</td>
                <td>${formatDate(exam.start_time)}</td>
                <td>
                    <span class="cbt-guru-status ${statusClass(exam.status)}">
                        ${escapeHTML(statusLabel(exam.status))}
                    </span>
                </td>
                <td>
                    <button class="cbt-guru-action"
                        data-action="exam-detail"
                        data-id="${escapeHTML(exam.id || '')}">
                        Detail
                    </button>
                </td>
            </tr>
        `).join('')
        : `
            <tr>
                <td colspan="5" class="cbt-guru-empty">
                    Belum ada ujian yang ditugaskan.
                </td>
            </tr>
        `;

    const gradingHTML = gradingRows.length
        ? gradingRows.slice(0, 5).map(item => `
            <div class="cbt-guru-grading-item">
                <div class="cbt-guru-grading-icon">✎</div>
                <div class="cbt-guru-grading-info">
                    <strong>${escapeHTML(item.student_name || 'Peserta')}</strong>
                    <span>${escapeHTML(item.exam_title || 'Ujian')}</span>
                    <small>
                        ${escapeHTML(item.subject_name || '-')}
                        ${item.class_name
                            ? ' • ' + escapeHTML(item.class_name)
                            : ''}
                    </small>
                </div>
                <button class="cbt-guru-grade-button"
                    data-action="grade"
                    data-id="${escapeHTML(item.session_id || item.id || '')}">
                    Koreksi
                </button>
            </div>
        `).join('')
        : `
            <div class="cbt-guru-empty-box">
                <div class="cbt-guru-empty-icon">✓</div>
                <strong>Tidak ada koreksi tertunda</strong>
                <span>Semua jawaban esai sudah ditangani.</span>
            </div>
        `;

    container.innerHTML = `
        <section class="cbt-guru-dashboard">

            <header class="cbt-guru-welcome">
                <div>
                    <span class="cbt-guru-eyebrow">AREA PENDIDIK</span>
                    <h1>Dashboard Guru</h1>
                    <p>
                        Selamat datang,
                        <strong>${escapeHTML(teacher.full_name || 'Guru')}</strong>.
                        Pantau pelaksanaan dan hasil asesmen Anda.
                    </p>
                    <div class="cbt-guru-period">
                        <span>TAHUN PELAJARAN 2026/2027</span>
                        <span>SEMESTER GENAP</span>
                    </div>
                </div>

                <div class="cbt-guru-welcome-icon">▤</div>
            </header>

            <div class="cbt-guru-toolbar">
                <div>
                    <h2>Ringkasan Aktivitas</h2>
                    <p>Informasi aktivitas asesmen yang menjadi tanggung jawab Anda.</p>
                </div>

                <div class="cbt-guru-toolbar-actions">
                    <button class="cbt-guru-refresh"
                        data-action="refresh">
                        ↻ Muat Ulang
                    </button>
                    <button class="cbt-guru-logout"
                        data-action="logout">
                        Keluar
                    </button>
                </div>
            </div>

            <div class="cbt-guru-stats">

                <article class="cbt-guru-stat-card blue">
                    <div class="cbt-guru-stat-icon">▤</div>
                    <div>
                        <span>Total Ujian</span>
                        <strong>${formatNumber(safeStats.totalExams)}</strong>
                        <small>Ujian yang ditugaskan</small>
                    </div>
                </article>

                <article class="cbt-guru-stat-card purple">
                    <div class="cbt-guru-stat-icon">♙</div>
                    <div>
                        <span>Total Peserta</span>
                        <strong>${formatNumber(safeStats.totalParticipants)}</strong>
                        <small>Peserta pada ujian Anda</small>
                    </div>
                </article>

                <article class="cbt-guru-stat-card orange">
                    <div class="cbt-guru-stat-icon">✎</div>
                    <div>
                        <span>Esai Belum Dikoreksi</span>
                        <strong>${formatNumber(safeStats.pendingEssays)}</strong>
                        <small>Menunggu penilaian guru</small>
                    </div>
                </article>

                <article class="cbt-guru-stat-card green">
                    <div class="cbt-guru-stat-icon">✓</div>
                    <div>
                        <span>Ujian Selesai</span>
                        <strong>${formatNumber(safeStats.completedExams)}</strong>
                        <small>Pelaksanaan selesai</small>
                    </div>
                </article>

            </div>

            <div class="cbt-guru-quick-grid">
                <button class="cbt-guru-quick-card"
                    data-action="navigate"
                    data-page="daftar-ujian">
                    <span class="cbt-guru-quick-icon blue">▤</span>
                    <span>
                        <strong>Daftar Ujian</strong>
                        <small>Lihat ujian yang ditugaskan</small>
                    </span>
                    <b>→</b>
                </button>

                <button class="cbt-guru-quick-card"
                    data-action="navigate"
                    data-page="koreksi-esai">
                    <span class="cbt-guru-quick-icon orange">✎</span>
                    <span>
                        <strong>Koreksi Esai</strong>
                        <small>Periksa jawaban peserta</small>
                    </span>
                    <b>→</b>
                </button>

                <button class="cbt-guru-quick-card"
                    data-action="navigate"
                    data-page="analisis-nilai">
                    <span class="cbt-guru-quick-icon green">▥</span>
                    <span>
                        <strong>Analisis Nilai</strong>
                        <small>Lihat hasil dan statistik</small>
                    </span>
                    <b>→</b>
                </button>

                <button class="cbt-guru-quick-card"
                    data-action="navigate"
                    data-page="arsip-semester">
                    <span class="cbt-guru-quick-icon purple">▤</span>
                    <span>
                        <strong>Arsip Semester</strong>
                        <small>Lihat arsip ujian mapel yang diampu</small>
                    </span>
                    <b>→</b>
                </button>

                <button class="cbt-guru-quick-card"
                    data-action="navigate"
                    data-page="bank-soal">
                    <span class="cbt-guru-quick-icon blue">✎</span>
                    <span>
                        <strong>Bank Soal</strong>
                        <small>Buat dan kelola soal mata pelajaran Anda</small>
                    </span>
                    <b>→</b>
                </button>
            </div>

            <div class="cbt-guru-content-grid">

                <section class="cbt-guru-panel cbt-guru-exam-panel">
                    <div class="cbt-guru-panel-header">
                        <div>
                            <h2>Ujian yang Ditugaskan</h2>
                            <p>Daftar asesmen yang menjadi tanggung jawab Anda.</p>
                        </div>
                        <button data-action="navigate"
                            data-page="daftar-ujian">
                            Lihat Semua →
                        </button>
                    </div>

                    <div class="cbt-guru-table-wrap">
                        <table class="cbt-guru-table">
                            <thead>
                                <tr>
                                    <th>Nama Ujian</th>
                                    <th>Kelas</th>
                                    <th>Jadwal</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${examHTML}
                            </tbody>
                        </table>
                    </div>
                </section>

                <section class="cbt-guru-panel cbt-guru-grading-panel">
                    <div class="cbt-guru-panel-header">
                        <div>
                            <h2>Perlu Dikoreksi</h2>
                            <p>Jawaban esai yang menunggu penilaian.</p>
                        </div>
                        <span class="cbt-guru-count">
                            ${formatNumber(safeStats.pendingEssays)}
                        </span>
                    </div>

                    <div class="cbt-guru-grading-list">
                        ${gradingHTML}
                    </div>

                    <button class="cbt-guru-all-grading"
                        data-action="navigate"
                        data-page="koreksi-esai">
                        Buka Halaman Koreksi Esai →
                    </button>
                </section>

            </div>

            <footer class="cbt-guru-footer">
                <span>CBT ASTS • SMK Muhammadiyah 3 Wates</span>
                <span>Portal Guru</span>
            </footer>

            ${loading ? `
                <div class="cbt-guru-loading">
                    <span class="cbt-guru-spinner"></span>
                    Memuat data...
                </div>
            ` : ''}

        </section>
    `;

    const clickHandler = event => {
        const button = event.target.closest('[data-action]');
        if (!button || !container.contains(button)) return;

        const action = button.dataset.action;

        if (action === 'refresh') {
            onRefresh();
        }

        if (action === 'logout') {
            onLogout();
        }

        if (action === 'navigate') {
            onNavigate(button.dataset.page);
        }

        if (action === 'grade') {
            onNavigate('koreksi-esai', {
                sessionId: button.dataset.id
            });
        }

        if (action === 'exam-detail') {
            onNavigate('daftar-ujian', {
                examId: button.dataset.id
            });
        }
    };

    container.addEventListener('click', clickHandler);

    return {
        destroy() {
            container.removeEventListener('click', clickHandler);
            container.innerHTML = '';
        }
    };
}

export function destroyDashboardGuru(target) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container) container.innerHTML = '';
}
