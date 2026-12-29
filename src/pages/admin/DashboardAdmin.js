
/**
 * Dashboard Admin CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Fungsi:
 * - Menampilkan statistik sistem.
 * - Menampilkan aktivitas terbaru.
 * - Menampilkan menu akses cepat.
 * - Menyediakan tombol refresh dan logout.
 *
 * Contoh pemanggilan:
 *
 * renderDashboardAdmin(document.querySelector('#page-container'), {
 *   stats: {
 *     students: 300,
 *     teachers: 25,
 *     classes: 12,
 *     exams: 8,
 *     activeExams: 2,
 *     participants: 145
 *   },
 *   activities: [],
 *   onNavigate: (page) => console.log(page),
 *   onRefresh: () => console.log('Refresh'),
 *   onLogout: () => console.log('Logout')
 * });
 */

let dashboardAdminCleanup = null;

const adminDashboardEscape = (value) => {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
};

const adminDashboardNumber = (value) => {
    return new Intl.NumberFormat('id-ID').format(Number(value) || 0);
};

const adminDashboardDate = (value) => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).format(date);
};

const adminDashboardStatCard = ({
    label,
    value,
    description,
    icon,
    color,
    page
}) => `
    <button
        type="button"
        class="cbt-admin-dashboard-stat-card"
        data-action="navigate"
        data-page="${adminDashboardEscape(page)}"
        aria-label="Buka ${adminDashboardEscape(label)}"
    >
        <div class="cbt-admin-dashboard-stat-top">
            <span class="cbt-admin-dashboard-stat-icon ${adminDashboardEscape(color)}">
                ${icon}
            </span>
            <span class="cbt-admin-dashboard-stat-arrow">↗</span>
        </div>

        <div class="cbt-admin-dashboard-stat-value">
            ${adminDashboardNumber(value)}
        </div>

        <div class="cbt-admin-dashboard-stat-label">
            ${adminDashboardEscape(label)}
        </div>

        <div class="cbt-admin-dashboard-stat-description">
            ${adminDashboardEscape(description)}
        </div>
    </button>
`;

const adminDashboardActivityItem = (activity) => {
    const type = activity.type || 'info';

    const icons = {
        login: '↪',
        exam: '▣',
        student: '♙',
        question: '☷',
        result: '✓',
        warning: '⚠',
        info: '•'
    };

    const actionLabels = {
        permanently_delete_teacher: 'Penghapusan permanen data guru',
        delete_teacher: 'Penghapusan data guru',
        update_teacher: 'Pembaruan data guru',
        create_teacher: 'Penambahan data guru',
        import_students: 'Impor data siswa',
        create_student: 'Penambahan data siswa',
        update_student: 'Pembaruan data siswa',
        create_exam: 'Pembuatan ujian',
        update_exam: 'Pembaruan pengaturan ujian',
        publish_exam: 'Publikasi ujian',
        archive_exam: 'Pengarsipan ujian',
        grade_essay: 'Penilaian jawaban esai'
    };

    const entityLabels = {
        profiles: 'Data akun',
        students: 'Data siswa',
        classes: 'Data kelas',
        subjects: 'Data mata pelajaran',
        exams: 'Data ujian',
        questions: 'Bank soal',
        exam_sessions: 'Sesi ujian',
        exam_answers: 'Jawaban peserta',
        academic_years: 'Periode akademik'
    };

    const rawAction = String(activity.action || activity.title || 'Aktivitas sistem');
    const readableAction = actionLabels[rawAction] || rawAction
        .replace(/[_-]+/g, ' ')
        .replace(/\\b\\w/g, (letter) => letter.toUpperCase());

    const entityTable = String(activity.entity_table || '');
    const readableDescription = entityLabels[entityTable]
        || activity.description
        || 'Aktivitas sistem';

    return `
        <div class="cbt-admin-dashboard-activity-item">
            <div class="cbt-admin-dashboard-activity-icon ${adminDashboardEscape(type)}">
                ${icons[type] || icons.info}
            </div>

            <div class="cbt-admin-dashboard-activity-content">
                <div class="cbt-admin-dashboard-activity-title">
                    ${adminDashboardEscape(readableAction)}
                </div>

                <div class="cbt-admin-dashboard-activity-description">
                    ${adminDashboardEscape(readableDescription)}
                </div>

                <div class="cbt-admin-dashboard-activity-actor">
                    ${adminDashboardEscape(activity.actor_name || 'Pengguna tidak diketahui')}
                    ${activity.actor_role ? ` · ${adminDashboardEscape(({ admin: 'Admin', teacher: 'Guru', proctor: 'Proktor', student: 'Peserta' })[activity.actor_role] || activity.actor_role)}` : ''}
                </div>

                <div class="cbt-admin-dashboard-activity-time">
                    ${adminDashboardDate(activity.created_at || activity.createdAt)}
                </div>
            </div>
        </div>
    `;
};

/**
 * Render dashboard administrator.
 *
 * @param {HTMLElement} target
 * @param {Object} options
 */
export function renderDashboardAdmin(target, options = {}) {
    if (!target) {
        console.error('Dashboard Admin: elemen target tidak ditemukan.');
        return;
    }

    if (dashboardAdminCleanup) {
        dashboardAdminCleanup();
        dashboardAdminCleanup = null;
    }

    const {
        stats = {},
        activities = [],
        admin = {},
        academicPeriod = null,
        onNavigate = () => {},
        onRefresh = () => {},
        onLogout = () => {}
    } = options;

    const periodName = academicPeriod?.name || 'Belum diatur';
    const periodSemester = academicPeriod?.semester || 'Belum diatur';

    const statData = {
        students: stats.students ?? 0,
        teachers: stats.teachers ?? 0,
        classes: stats.classes ?? 0,
        exams: stats.exams ?? 0,
        activeExams: stats.activeExams ?? 0,
        participants: stats.participants ?? 0,
        totalSessions: stats.totalSessions ?? stats.participants ?? 0,
        activeSessions: stats.activeSessions ?? 0,
        submittedSessions: stats.submittedSessions ?? 0,
        disconnectedSessions: stats.disconnectedSessions ?? 0
    };

    const submittedPercent = statData.totalSessions > 0
        ? Math.min(100, Math.round(statData.submittedSessions / statData.totalSessions * 100))
        : 0;

    const activityList = Array.isArray(activities)
        ? activities.slice(0, 8)
        : [];

    target.innerHTML = `
        <section class="cbt-admin-dashboard">

            <!-- Header -->
            <div class="cbt-admin-dashboard-header">
                <div>
                    <div class="cbt-admin-dashboard-eyebrow">
                        PANEL ADMINISTRATOR
                    </div>

                    <h1>Dashboard Admin</h1>

                    <p>
                        Selamat datang,
                        <strong>${adminDashboardEscape(admin.full_name || admin.name || 'Administrator')}</strong>.
                        Kelola seluruh aktivitas CBT ASTS dari halaman ini.
                    </p>
                </div>

                <div class="cbt-admin-dashboard-header-actions">
                    <button
                        type="button"
                        class="cbt-admin-dashboard-refresh"
                        data-action="refresh"
                    >
                        ↻ <span>Refresh</span>
                    </button>

                    <button
                        type="button"
                        class="cbt-admin-dashboard-logout"
                        data-action="logout"
                    >
                        Keluar
                    </button>
                </div>
            </div>

            <!-- Informasi Tahun Pelajaran -->
            <div class="cbt-admin-dashboard-period">
                <div class="cbt-admin-dashboard-period-icon">▦</div>

                <div>
                    <strong>Tahun Pelajaran ${adminDashboardEscape(periodName)}</strong>
                    <span>Semester ${adminDashboardEscape(periodSemester)} · SMK Muhammadiyah 3 Wates</span>
                </div>

                <span class="cbt-admin-dashboard-period-status">
                    Sistem CBT ASTS
                </span>
            </div>

            <!-- Statistik -->
            <div class="cbt-admin-dashboard-section-heading">
                <div>
                    <h2>Ringkasan Sistem</h2>
                    <p>Informasi umum pengelolaan asesmen</p>
                </div>
            </div>

            <div class="cbt-admin-dashboard-stats">
                ${adminDashboardStatCard({
                    label: 'Total Siswa',
                    value: statData.students,
                    description: 'Data peserta terdaftar',
                    icon: '♙',
                    color: 'blue',
                    page: 'data-siswa'
                })}

                ${adminDashboardStatCard({
                    label: 'Total Guru',
                    value: statData.teachers,
                    description: 'Akun guru terdaftar',
                    icon: '♧',
                    color: 'purple',
                    page: 'data-guru'
                })}

                ${adminDashboardStatCard({
                    label: 'Total Kelas',
                    value: statData.classes,
                    description: 'Kelas aktif',
                    icon: '▤',
                    color: 'orange',
                    page: 'data-kelas'
                })}

                ${adminDashboardStatCard({
                    label: 'Total Ujian',
                    value: statData.exams,
                    description: 'Ujian yang dibuat',
                    icon: '▣',
                    color: 'green',
                    page: 'pengaturan-ujian'
                })}

                ${adminDashboardStatCard({
                    label: 'Ujian Berlangsung',
                    value: statData.activeExams,
                    description: 'Ujian sedang aktif',
                    icon: '◷',
                    color: 'red',
                    page: 'monitoring-ujian'
                })}

                ${adminDashboardStatCard({
                    label: 'Peserta Ujian',
                    value: statData.participants,
                    description: 'Peserta terdaftar pada ujian',
                    icon: '♧',
                    color: 'teal',
                    page: 'monitoring-ujian'
                })}
            </div>

            <!-- Ringkasan kondisi sesi peserta -->
            <section class="cbt-admin-session-overview" aria-labelledby="cbt-admin-session-title">
                <div class="cbt-admin-session-heading">
                    <div>
                        <h2 id="cbt-admin-session-title">Kondisi Sesi Peserta</h2>
                        <p>Ringkasan status pengerjaan dari seluruh sesi ujian</p>
                    </div>
                    <div class="cbt-admin-session-total">
                        <strong>${adminDashboardNumber(statData.totalSessions)}</strong>
                        <span>Total sesi</span>
                    </div>
                </div>

                <div class="cbt-admin-session-progress" role="progressbar"
                    aria-label="Persentase sesi yang sudah dikirim"
                    aria-valuemin="0" aria-valuemax="100" aria-valuenow="${submittedPercent}">
                    <span style="width: ${submittedPercent}%"></span>
                </div>
                <div class="cbt-admin-session-progress-caption">
                    <span>${submittedPercent}% sesi sudah dikirim</span>
                    <span>${adminDashboardNumber(statData.submittedSessions)} dari ${adminDashboardNumber(statData.totalSessions)}</span>
                </div>

                <div class="cbt-admin-session-status-grid">
                    <div class="cbt-admin-session-status active">
                        <span class="cbt-admin-session-status-dot"></span>
                        <div><strong>${adminDashboardNumber(statData.activeSessions)}</strong><span>Sedang berlangsung</span></div>
                    </div>
                    <div class="cbt-admin-session-status submitted">
                        <span class="cbt-admin-session-status-dot"></span>
                        <div><strong>${adminDashboardNumber(statData.submittedSessions)}</strong><span>Sudah dikirim</span></div>
                    </div>
                    <div class="cbt-admin-session-status disconnected">
                        <span class="cbt-admin-session-status-dot"></span>
                        <div><strong>${adminDashboardNumber(statData.disconnectedSessions)}</strong><span>Terputus</span></div>
                    </div>
                </div>
            </section>

            <!-- Menu Utama -->
            <div class="cbt-admin-dashboard-section-heading">
                <div>
                    <h2>Menu Pengelolaan</h2>
                    <p>Akses cepat fitur administrasi</p>
                </div>
            </div>

            <div class="cbt-admin-dashboard-menu-grid">

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="data-siswa">
                    <span class="cbt-admin-dashboard-menu-icon blue">♙</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Data Siswa</strong>
                        <small>Tambah, ubah, impor, dan kelola siswa</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="data-kelas">
                    <span class="cbt-admin-dashboard-menu-icon orange">▤</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Data Kelas</strong>
                        <small>Kelola kelas dan rombongan belajar</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="manajemen-ruang">
                    <span class="cbt-admin-dashboard-menu-icon teal">▦</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Manajemen Ruang Ujian</strong>
                        <small>Buat ruang, tempatkan peserta, dan tugaskan Proktor</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="data-guru">
                    <span class="cbt-admin-dashboard-menu-icon purple">♧</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Data Guru</strong>
                        <small>Kelola akun dan data guru</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="data-mapel">
                    <span class="cbt-admin-dashboard-menu-icon green">▧</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Mata Pelajaran</strong>
                        <small>Atur daftar mata pelajaran</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="bank-soal">
                    <span class="cbt-admin-dashboard-menu-icon teal">☷</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Bank Soal</strong>
                        <small>Buat dan kelola soal asesmen</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="pengaturan-ujian">
                    <span class="cbt-admin-dashboard-menu-icon red">▣</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Pengaturan Ujian</strong>
                        <small>Jadwal, token, durasi, dan peserta</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="monitoring-ujian">
                    <span class="cbt-admin-dashboard-menu-icon blue">◉</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Monitoring Ujian</strong>
                        <small>Pantau aktivitas peserta secara langsung</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="hasil-ujian">
                    <span class="cbt-admin-dashboard-menu-icon green">▥</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Hasil dan Analisis</strong>
                        <small>Nilai, rekap, dan ekspor hasil ujian</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="arsip-semester">
                    <span class="cbt-admin-dashboard-menu-icon teal">▤</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Arsip Semester</strong>
                        <small>Lihat arsip lama dan unduh data Excel</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="perpindahan-semester">
                    <span class="cbt-admin-dashboard-menu-icon orange">↻</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Perpindahan Semester</strong>
                        <small>Mulai rekap semester baru tanpa menghapus arsip lama</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="log-aktivitas">
                    <span class="cbt-admin-dashboard-menu-icon blue">▤</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Log Aktivitas</strong>
                        <small>Telusuri riwayat tindakan pengguna dan sistem</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

                <button type="button" class="cbt-admin-dashboard-menu-card"
                    data-action="navigate" data-page="manajemen-akun">
                    <span class="cbt-admin-dashboard-menu-icon purple">⚙</span>
                    <span class="cbt-admin-dashboard-menu-text">
                        <strong>Manajemen Akun</strong>
                        <small>Pengaturan akun dan hak akses</small>
                    </span>
                    <span class="cbt-admin-dashboard-menu-arrow">›</span>
                </button>

            </div>

            <!-- Aktivitas -->
            <div class="cbt-admin-dashboard-bottom">
                <div class="cbt-admin-dashboard-activity-panel">
                    <div class="cbt-admin-dashboard-panel-heading">
                        <div>
                            <h2>Aktivitas Terbaru</h2>
                            <p>Catatan aktivitas sistem CBT ASTS</p>
                        </div>
                    </div>

                    <div class="cbt-admin-dashboard-activity-list">
                        ${
                            activityList.length
                                ? activityList.map(adminDashboardActivityItem).join('')
                                : `
                                    <div class="cbt-admin-dashboard-empty">
                                        <span>▤</span>
                                        <strong>Belum ada aktivitas</strong>
                                        <small>Aktivitas sistem akan ditampilkan di sini.</small>
                                    </div>
                                `
                        }
                    </div>
                </div>

                <div class="cbt-admin-dashboard-info-panel">
                    <div class="cbt-admin-dashboard-info-icon">i</div>

                    <h3>Informasi Sistem</h3>

                    <p>
                        Dashboard ini merupakan pusat pengelolaan CBT ASTS
                        SMK Muhammadiyah 3 Wates.
                    </p>

                    <div class="cbt-admin-dashboard-info-row">
                        <span>Nama aplikasi</span>
                        <strong>CBT ASTS</strong>
                    </div>

                    <div class="cbt-admin-dashboard-info-row">
                        <span>Versi</span>
                        <strong>1.0.0</strong>
                    </div>

                    <div class="cbt-admin-dashboard-info-row">
                        <span>Tahun pelajaran</span>
                        <strong>${adminDashboardEscape(periodName)}</strong>
                    </div>

                    <div class="cbt-admin-dashboard-info-row">
                        <span>Semester</span>
                        <strong>${adminDashboardEscape(periodSemester)}</strong>
                    </div>
                </div>
            </div>

            <div class="cbt-admin-dashboard-footer">
                CBT ASTS · SMK Muhammadiyah 3 Wates
                <span>Hak akses administrator</span>
            </div>

        </section>
    `;

    const handleClick = (event) => {
        const button = event.target.closest('[data-action]');

        if (!button || !target.contains(button)) return;

        const action = button.dataset.action;

        if (action === 'navigate') {
            const page = button.dataset.page;
            if (page) onNavigate(page);
        }

        if (action === 'refresh') {
            onRefresh();
        }

        if (action === 'logout') {
            onLogout();
        }
    };

    target.addEventListener('click', handleClick);

    dashboardAdminCleanup = () => {
        target.removeEventListener('click', handleClick);
    };

    return {
        destroy: destroyDashboardAdmin
    };
}

/**
 * Membersihkan event listener dashboard.
 */
export function destroyDashboardAdmin() {
    if (dashboardAdminCleanup) {
        dashboardAdminCleanup();
        dashboardAdminCleanup = null;
    }
}
