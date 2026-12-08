
/*
==================================================
 CBT ASTS
 SMK MUHAMMADIYAH 3 WATES
 Tahun Pelajaran 2026/2027
==================================================
 File: src/main.js
 Fungsi: Entry point aplikasi
==================================================
*/

// Import stylesheet
import './styles/main.css';

// Import konfigurasi aplikasi
import { APP_CONFIG } from './config/app-config.js';

// Elemen utama aplikasi
const app = document.getElementById('app');
const loadingScreen = document.getElementById('app-loading');
const pageContainer = document.getElementById('page-container');
const notificationContainer = document.getElementById('notification-container');

// Tombol login
const studentLoginButton = document.getElementById('btn-login-student');
const staffLoginButton = document.getElementById('btn-login-staff');

/**
 * Menampilkan notifikasi aplikasi
 */
function showNotification(message, type = 'info') {
    if (!notificationContainer) return;

    const notification = document.createElement('div');

    notification.className = `notification notification-${type}`;
    notification.textContent = message;

    notificationContainer.appendChild(notification);

    setTimeout(() => {
        notification.remove();
    }, 4000);
}

/**
 * Menampilkan halaman login
 */
function renderLoginPage(userType) {
    if (!pageContainer) return;

    const isStudent = userType === 'student';

    const title = isStudent
        ? 'Login Peserta Asesmen'
        : 'Login Petugas Asesmen';

    const description = isStudent
        ? 'Silakan masukkan username dan password peserta.'
        : 'Silakan masuk menggunakan akun petugas.';

    const usernameLabel = isStudent
        ? 'Username / NIS'
        : 'Email Petugas';

    const usernamePlaceholder = isStudent
        ? 'Masukkan username atau NIS'
        : 'Masukkan email petugas';

    pageContainer.innerHTML = `
        <div class="login-page">
            <div class="login-card">

                <button
                    type="button"
                    id="btn-back-home"
                    class="btn-back"
                >
                    ← Kembali ke Beranda
                </button>

                <div class="login-heading">
                    <div class="login-logo">CBT</div>

                    <span class="welcome-label">
                        SISTEM ASESMEN DIGITAL
                    </span>

                    <h2>${title}</h2>
                    <p>${description}</p>
                </div>

                <form id="login-form">

                    <div class="form-group">
                        <label for="login-username">
                            ${usernameLabel}
                        </label>

                        <input
                            type="${isStudent ? 'text' : 'email'}"
                            id="login-username"
                            name="username"
                            placeholder="${usernamePlaceholder}"
                            autocomplete="username"
                            required
                        >
                    </div>

                    <div class="form-group">
                        <label for="login-password">
                            Password
                        </label>

                        <input
                            type="password"
                            id="login-password"
                            name="password"
                            placeholder="Masukkan password"
                            autocomplete="current-password"
                            required
                        >
                    </div>

                    <button
                        type="submit"
                        id="btn-submit-login"
                        class="btn btn-primary btn-login-submit"
                    >
                        Masuk ke Sistem
                    </button>

                </form>

                <div class="login-security">
                    <span>🔒</span>
                    <small>
                        Akses terlindungi untuk pengguna terdaftar.
                    </small>
                </div>

            </div>
        </div>
    `;

    document
        .getElementById('btn-back-home')
        .addEventListener('click', renderHomePage);

    document
        .getElementById('login-form')
        .addEventListener('submit', handleLogin);
}

/**
 * Proses login sementara
 *
 * Autentikasi Supabase akan diintegrasikan
 * setelah layanan auth selesai dibuat.
 */
async function handleLogin(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const submitButton = document.getElementById('btn-submit-login');

    const formData = new FormData(form);

    const username = formData.get('username')?.toString().trim();
    const password = formData.get('password')?.toString();

    if (!username || !password) {
        showNotification('Username dan password wajib diisi.', 'error');
        return;
    }

    submitButton.disabled = true;
    submitButton.textContent = 'Memproses...';

    try {
        // Integrasi autentikasi Supabase akan ditambahkan
        // pada tahap pembuatan authService.js.

        showNotification(
            'Modul autentikasi belum diaktifkan. Integrasi Supabase akan dilakukan pada tahap berikutnya.',
            'info'
        );

    } catch (error) {
        console.error('Login error:', error);

        showNotification(
            'Terjadi kesalahan saat memproses login.',
            'error'
        );

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = 'Masuk ke Sistem';
    }
}

/**
 * Menampilkan halaman beranda
 */
function renderHomePage() {
    pageContainer.innerHTML = `
        <div class="welcome-section">

            <div class="welcome-card">

                <div class="welcome-icon">
                    <span>CBT</span>
                </div>

                <div class="welcome-text">
                    <span class="welcome-label">
                        SISTEM ASESMEN DIGITAL
                    </span>

                    <h2>
                        Selamat Datang di
                        <strong>CBT ASTS</strong>
                    </h2>

                    <p>
                        Sistem Asesmen Sumatif Tengah Semester
                        SMK Muhammadiyah 3 Wates.
                    </p>
                </div>

                <div class="welcome-divider"></div>

                <div class="login-options">

                    <div class="login-option">
                        <div class="option-icon student-icon">
                            <span>01</span>
                        </div>

                        <div class="option-description">
                            <h3>Peserta Asesmen</h3>
                            <p>Login untuk mengikuti ujian online.</p>
                        </div>

                        <button
                            type="button"
                            id="btn-login-student"
                            class="btn btn-primary"
                        >
                            Login Peserta
                        </button>
                    </div>

                    <div class="login-option">
                        <div class="option-icon staff-icon">
                            <span>02</span>
                        </div>

                        <div class="option-description">
                            <h3>Petugas Asesmen</h3>
                            <p>Admin, guru, dan proktor.</p>
                        </div>

                        <button
                            type="button"
                            id="btn-login-staff"
                            class="btn btn-secondary"
                        >
                            Login Petugas
                        </button>
                    </div>

                </div>

                <div class="welcome-footer">
                    <span>Terintegrasi dengan sistem asesmen digital</span>
                    <span>© 2026 CBT ASTS</span>
                </div>

            </div>

        </div>
    `;

    attachHomeEvents();
}

/**
 * Mengaktifkan tombol pada halaman beranda
 */
function attachHomeEvents() {
    document
        .getElementById('btn-login-student')
        ?.addEventListener('click', () => {
            renderLoginPage('student');
        });

    document
        .getElementById('btn-login-staff')
        ?.addEventListener('click', () => {
            renderLoginPage('staff');
        });
}

/**
 * Inisialisasi aplikasi
 */
function initializeApp() {
    try {
        if (!app || !pageContainer) {
            throw new Error('Elemen utama aplikasi tidak ditemukan.');
        }

        console.log(
            `${APP_CONFIG.name} v${APP_CONFIG.version} berhasil dimuat.`
        );

        renderHomePage();

    } catch (error) {
        console.error('Application initialization error:', error);

        showNotification(
            'Aplikasi gagal dimuat. Silakan muat ulang halaman.',
            'error'
        );

    } finally {
        if (loadingScreen) {
            loadingScreen.style.display = 'none';
        }
    }
}

// Jalankan aplikasi setelah DOM siap
document.addEventListener('DOMContentLoaded', initializeApp);

/* =========================================
   CBT ASTS - DASHBOARD PROKTOR
========================================= */

.cbt-proctor-dashboard {
    display: flex;
    flex-direction: column;
    gap: 22px;
    padding: 24px;
    color: #17233d;
}

.cbt-proctor-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 20px;
    flex-wrap: wrap;
}

.cbt-proctor-eyebrow {
    color: #64748b;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 1.5px;
    margin-bottom: 7px;
}

.cbt-proctor-heading h1 {
    margin: 0 0 7px;
    font-size: 27px;
    font-weight: 800;
}

.cbt-proctor-heading p,
.cbt-proctor-panel-heading p {
    margin: 0;
    color: #718096;
    font-size: 13px;
}

.cbt-proctor-heading-actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
}

.cbt-proctor-button {
    border: 0;
    border-radius: 9px;
    padding: 11px 16px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: .2s;
}

.cbt-proctor-button:hover {
    transform: translateY(-1px);
    filter: brightness(.97);
}

.cbt-proctor-button.primary {
    background: #1746a2;
    color: #fff;
}

.cbt-proctor-button.secondary {
    background: #fff;
    color: #334155;
    border: 1px solid #dbe3ee;
}

.cbt-proctor-session-banner {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px 19px;
    background: #eef5ff;
    border: 1px solid #d9e8ff;
    border-radius: 12px;
}

.cbt-proctor-session-indicator {
    width: 10px;
    height: 10px;
    flex-shrink: 0;
    background: #16a34a;
    border-radius: 50%;
    box-shadow: 0 0 0 5px #dcfce7;
}

.cbt-proctor-session-banner strong,
.cbt-proctor-session-banner span {
    display: block;
}

.cbt-proctor-session-banner strong {
    font-size: 13px;
    margin-bottom: 3px;
}

.cbt-proctor-session-banner span {
    color: #64748b;
    font-size: 12px;
}

.cbt-proctor-session-date {
    margin-left: auto;
    color: #52647e;
    font-size: 12px;
    font-weight: 600;
    text-align: right;
}

.cbt-proctor-stat-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 14px;
}

.cbt-proctor-stat-card {
    min-width: 0;
    padding: 17px;
    background: #fff;
    border: 1px solid #e7ebf2;
    border-radius: 13px;
    box-shadow: 0 3px 12px rgba(15, 35, 70, .035);
}

.cbt-proctor-stat-top {
    display: flex;
    align-items: center;
    gap: 9px;
}

.cbt-proctor-stat-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: #eff6ff;
    font-size: 17px;
}

.cbt-proctor-stat-label {
    color: #64748b;
    font-size: 11px;
    font-weight: 700;
}

.cbt-proctor-stat-value {
    margin-top: 16px;
    font-size: 29px;
    line-height: 1;
    font-weight: 800;
    color: #17233d;
}

.cbt-proctor-stat-description {
    margin-top: 8px;
    color: #8491a5;
    font-size: 10px;
}

.cbt-proctor-stat-card.green .cbt-proctor-stat-icon {
    background: #dcfce7;
}

.cbt-proctor-stat-card.purple .cbt-proctor-stat-icon {
    background: #f3e8ff;
}

.cbt-proctor-stat-card.orange .cbt-proctor-stat-icon {
    background: #ffedd5;
}

.cbt-proctor-stat-card.red .cbt-proctor-stat-icon {
    background: #fee2e2;
}

.cbt-proctor-overview-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px;
}

.cbt-proctor-panel {
    min-width: 0;
    padding: 21px;
    background: #fff;
    border: 1px solid #e7ebf2;
    border-radius: 13px;
    box-shadow: 0 3px 12px rgba(15, 35, 70, .035);
}

.cbt-proctor-panel-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;
}

.cbt-proctor-panel-heading h2 {
    margin: 0 0 5px;
    font-size: 16px;
    font-weight: 800;
}

.cbt-proctor-text-button {
    border: 0;
    padding: 5px;
    background: transparent;
    color: #2456ae;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
}

.cbt-proctor-progress-list {
    display: flex;
    flex-direction: column;
    gap: 20px;
}

.cbt-proctor-progress-label {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 8px;
    color: #64748b;
    font-size: 12px;
}

.cbt-proctor-progress-label strong {
    color: #17233d;
}

.cbt-proctor-progress-track {
    height: 9px;
    overflow: hidden;
    background: #edf1f6;
    border-radius: 20px;
}

.cbt-proctor-progress-fill {
    height: 100%;
    border-radius: 20px;
    transition: width .3s ease;
}

.cbt-proctor-progress-fill.green {
    background: #16a34a;
}

.cbt-proctor-progress-fill.purple {
    background: #8b5cf6;
}

.cbt-proctor-progress-fill.orange {
    background: #f59e0b;
}

.cbt-proctor-overview-note {
    margin-top: 22px;
    padding-top: 13px;
    border-top: 1px solid #edf0f5;
    color: #94a3b8;
    font-size: 11px;
}

.cbt-proctor-shortcuts {
    display: flex;
    flex-direction: column;
    gap: 9px;
}

.cbt-proctor-shortcut {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px;
    border: 1px solid #edf0f5;
    border-radius: 10px;
    background: #fff;
    text-align: left;
    cursor: pointer;
    transition: .2s;
}

.cbt-proctor-shortcut:hover {
    border-color: #b8cbed;
    background: #f8faff;
}

.cbt-proctor-shortcut > span:nth-child(2) {
    flex: 1;
    min-width: 0;
}

.cbt-proctor-shortcut strong,
.cbt-proctor-shortcut small {
    display: block;
}

.cbt-proctor-shortcut strong {
    color: #25334b;
    font-size: 12px;
}

.cbt-proctor-shortcut small {
    margin-top: 4px;
    color: #8491a5;
    font-size: 10px;
}

.shortcut-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border-radius: 9px;
    font-size: 17px;
}

.shortcut-icon.blue {
    background: #eaf2ff;
}

.shortcut-icon.red {
    background: #fee2e2;
}

.shortcut-icon.purple {
    background: #f3e8ff;
}

.shortcut-arrow {
    color: #94a3b8;
    font-size: 17px;
}

.cbt-proctor-table-wrap {
    width: 100%;
    overflow-x: auto;
}

.cbt-proctor-table {
    width: 100%;
    border-collapse: collapse;
    white-space: nowrap;
}

.cbt-proctor-table th {
    padding: 12px 11px;
    background: #f7f9fc;
    color: #64748b;
    font-size: 10px;
    font-weight: 800;
    text-align: left;
}

.cbt-proctor-table td {
    padding: 13px 11px;
    border-bottom: 1px solid #edf0f5;
    color: #475569;
    font-size: 11px;
}

.cbt-proctor-participant-name {
    color: #1e293b;
    font-size: 12px;
    font-weight: 700;
}

.cbt-proctor-participant-sub {
    margin-top: 3px;
    color: #94a3b8;
    font-size: 10px;
}

.cbt-proctor-status {
    display: inline-flex;
    align-items: center;
    padding: 5px 9px;
    border-radius: 20px;
    font-size: 10px;
    font-weight: 700;
}

.cbt-proctor-status.active {
    background: #dcfce7;
    color: #15803d;
}

.cbt-proctor-status.completed {
    background: #ede9fe;
    color: #6d28d9;
}

.cbt-proctor-status.disconnected {
    background: #ffedd5;
    color: #c2410c;
}

.cbt-proctor-status.waiting {
    background: #f1f5f9;
    color: #64748b;
}

.cbt-proctor-status.warning {
    background: #fee2e2;
    color: #b91c1c;
}

.cbt-proctor-small-button {
    padding: 6px 10px;
    border: 1px solid #dce5f2;
    border-radius: 7px;
    background: #fff;
    color: #2456ae;
    font-size: 10px;
    font-weight: 700;
    cursor: pointer;
}

.cbt-proctor-small-button:hover {
    background: #eff6ff;
}

.cbt-proctor-activity-list {
    display: flex;
    flex-direction: column;
}

.cbt-proctor-activity-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 13px 0;
    border-bottom: 1px solid #edf0f5;
}

.cbt-proctor-activity-item:last-child {
    border-bottom: 0;
}

.cbt-proctor-activity-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    flex-shrink: 0;
    border-radius: 50%;
    font-weight: 800;
}

.cbt-proctor-activity-icon.warning {
    background: #fee2e2;
    color: #dc2626;
}

.cbt-proctor-activity-content {
    flex: 1;
    min-width: 0;
}

.cbt-proctor-activity-title {
    color: #25334b;
    font-size: 12px;
    font-weight: 700;
}

.cbt-proctor-activity-description {
    margin-top: 4px;
    color: #64748b;
    font-size: 11px;
}

.cbt-proctor-activity-time {
    margin-top: 4px;
    color: #94a3b8;
    font-size: 10px;
}

.cbt-proctor-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 160px;
    color: #64748b;
    text-align: center;
}

.cbt-proctor-empty.compact {
    min-height: 120px;
}

.cbt-proctor-empty .empty-icon {
    margin-bottom: 10px;
    font-size: 27px;
}

.cbt-proctor-empty strong {
    color: #475569;
    font-size: 13px;
}

.cbt-proctor-empty p {
    margin: 7px 0 0;
    font-size: 11px;
}

.cbt-proctor-loader {
    width: 27px;
    height: 27px;
    border: 3px solid #e2e8f0;
    border-top-color: #2456ae;
    border-radius: 50%;
    animation: cbtProctorSpin .8s linear infinite;
}

@keyframes cbtProctorSpin {
    to { transform: rotate(360deg); }
}

.cbt-proctor-footer-note {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 2px;
    color: #94a3b8;
    font-size: 10px;
}

.cbt-proctor-footer-note span:first-child {
    color: #64748b;
    font-weight: 800;
}

/* Tablet */
@media (max-width: 1100px) {
    .cbt-proctor-stat-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}

/* Mobile */
@media (max-width: 700px) {
    .cbt-proctor-dashboard {
        padding: 14px;
        gap: 15px;
    }

    .cbt-proctor-heading {
        align-items: flex-start;
    }

    .cbt-proctor-heading h1 {
        font-size: 22px;
    }

    .cbt-proctor-heading-actions {
        width: 100%;
    }

    .cbt-proctor-heading-actions button {
        flex: 1;
    }

    .cbt-proctor-session-banner {
        align-items: flex-start;
        flex-wrap: wrap;
    }

    .cbt-proctor-session-date {
        width: 100%;
        margin-left: 22px;
        text-align: left;
    }

    .cbt-proctor-stat-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
    }

    .cbt-proctor-stat-card {
        padding: 13px;
    }

    .cbt-proctor-stat-value {
        font-size: 25px;
    }

    .cbt-proctor-stat-label {
        font-size: 10px;
    }

    .cbt-proctor-overview-grid {
        grid-template-columns: 1fr;
        gap: 14px;
    }

    .cbt-proctor-panel {
        padding: 15px;
    }

    .cbt-proctor-panel-heading h2 {
        font-size: 14px;
    }

    .cbt-proctor-footer-note {
        flex-direction: column;
    }
}

@media (max-width: 380px) {
    .cbt-proctor-stat-grid {
        grid-template-columns: 1fr;
    }

    .cbt-proctor-heading-actions {
        flex-direction: column;
    }
}
