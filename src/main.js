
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
