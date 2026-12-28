import { APP_CONFIG } from '../../config/app-config.js';

/**
 * LOGIN SISWA
 * CBT ASTS
 * SMK Muhammadiyah 3 Wates
 */

import { loginStudent } from '../../services/authService.js';
import { isSupabaseConfigured } from '../../services/supabase.js';
import { notifyError, notifyInfo } from '../../components/Notification.js';

let loginInProgress = false;

/**
 * Membuat elemen HTML dengan aman.
 */
function createElement(tag, className, text = '') {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text) {
        element.textContent = text;
    }

    return element;
}

/**
 * Membuat halaman login peserta.
 *
 * @param {HTMLElement|string} target
 * @param {Object} options
 * @returns {HTMLElement|null}
 */
export function renderLoginSiswa(target, options = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Login siswa: container tidak ditemukan.');
        return null;
    }

    const {
        onSuccess = null,
        onBack = null,
        onSwitch = null
    } = options;

    container.replaceChildren();

    const page = createElement('section', 'student-login-page');

    // Panel utama
    const card = createElement('div', 'student-login-card');

    // Logo
    const logoWrapper = createElement('div', 'student-login-logo');

    const logo = document.createElement('img');
    logo.src = '/cbt-logo.svg';
    logo.alt = `Logo ${APP_CONFIG.name}`;
    logo.onerror = () => {
        logo.remove();
        logoWrapper.textContent = APP_CONFIG.productName;
    };

    logoWrapper.appendChild(logo);

    // Judul
    const heading = createElement(
        'h1',
        'student-login-title',
        'Login Peserta'
    );

    const subtitle = createElement(
        'p',
        'student-login-subtitle',
        'Silakan masuk menggunakan akun peserta asesmen Anda.'
    );

    // Pemilih jenis akun
    const modeSwitch = createElement('div', 'login-mode-switch');
    modeSwitch.setAttribute('role', 'group');
    modeSwitch.setAttribute('aria-label', 'Pilih jenis login');
    const studentMode = document.createElement('button');
    studentMode.type = 'button';
    studentMode.className = 'login-mode-option is-active';
    studentMode.textContent = 'Peserta';
    studentMode.setAttribute('aria-pressed', 'true');
    const staffMode = document.createElement('button');
    staffMode.type = 'button';
    staffMode.className = 'login-mode-option';
    staffMode.textContent = 'Petugas';
    staffMode.setAttribute('aria-pressed', 'false');
    staffMode.addEventListener('click', () => { if (typeof onSwitch === 'function') onSwitch('staff'); });
    modeSwitch.append(studentMode, staffMode);

    // Form
    const form = document.createElement('form');
    form.className = 'student-login-form';
    form.noValidate = true;

    // Username / NIS
    const usernameGroup = createElement(
        'div',
        'student-login-field'
    );

    const usernameLabel = createElement(
        'label',
        '',
        'NIS / Nomor Induk Siswa'
    );

    usernameLabel.htmlFor = 'student-username';

    const usernameInput = document.createElement('input');
    usernameInput.id = 'student-username';
    usernameInput.name = 'username';
    usernameInput.type = 'text';
    usernameInput.placeholder = 'Masukkan NIS Anda';
    usernameInput.autocomplete = 'username';
    usernameInput.required = true;
    usernameInput.maxLength = 50;

    usernameGroup.append(
        usernameLabel,
        usernameInput
    );

    // Password
    const passwordGroup = createElement(
        'div',
        'student-login-field'
    );

    const passwordLabel = createElement(
        'label',
        '',
        'Password'
    );

    passwordLabel.htmlFor = 'student-password';

    const passwordWrapper = createElement(
        'div',
        'student-password-wrapper'
    );

    const passwordInput = document.createElement('input');
    passwordInput.id = 'student-password';
    passwordInput.name = 'password';
    passwordInput.type = 'password';
    passwordInput.placeholder = 'Masukkan password';
    passwordInput.autocomplete = 'current-password';
    passwordInput.required = true;
    passwordInput.maxLength = 128;

    const togglePassword = document.createElement('button');
    togglePassword.type = 'button';
    togglePassword.className = 'student-password-toggle';
    togglePassword.innerHTML = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>";
    togglePassword.title = 'Tampilkan password';
    togglePassword.setAttribute(
        'aria-label',
        'Tampilkan password'
    );

    togglePassword.addEventListener('click', () => {
        const isHidden = passwordInput.type === 'password';

        passwordInput.type = isHidden ? 'text' : 'password';
        togglePassword.innerHTML = isHidden ? "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8\"/><path d=\"M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a15 15 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.4 0 2.7-.3 3.8-.8\"/></svg>" : "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>";
        togglePassword.title = isHidden ? 'Sembunyikan password' : 'Tampilkan password';

        togglePassword.setAttribute(
            'aria-label',
            isHidden ? 'Sembunyikan password' : 'Tampilkan password'
        );
    });

    passwordWrapper.append(
        passwordInput,
        togglePassword
    );

    passwordGroup.append(
        passwordLabel,
        passwordWrapper
    );

    // Tombol login
    const submitButton = document.createElement('button');
    submitButton.type = 'submit';
    submitButton.className = 'student-login-submit';
    submitButton.textContent = 'Masuk ke Sistem';

    // Pesan informasi
    const helpText = createElement(
        'p',
        'student-login-help',
        'Gunakan akun yang telah diberikan oleh pihak sekolah.'
    );

    // Tombol kembali
    const backButton = document.createElement('button');
    backButton.type = 'button';
    backButton.className = 'student-login-back';
    backButton.textContent = '← Kembali ke Halaman Utama';

    backButton.addEventListener('click', () => {
        if (typeof onBack === 'function') {
            onBack();
        }
    });

    // Susun form
    form.append(
        usernameGroup,
        passwordGroup,
        submitButton,
        helpText
    );

    // Identitas aplikasi
    const footer = createElement(
        'div',
        'student-login-footer',
        'CBT ASTS • SMK Muhammadiyah 3 Wates'
    );

    card.append(
        logoWrapper,
        heading,
        subtitle,
        modeSwitch,
        form,
        backButton,
        footer
    );

    page.appendChild(card);
    container.appendChild(page);

    /**
     * Proses login.
     */
    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (loginInProgress) return;

        const username = usernameInput.value.trim();
        const password = passwordInput.value;

        if (!username) {
            notifyInfo('Silakan masukkan NIS.');
            usernameInput.focus();
            return;
        }

        if (!password) {
            notifyInfo('Silakan masukkan password.');
            passwordInput.focus();
            return;
        }

        if (!isSupabaseConfigured) {
            notifyError(
                'Koneksi Supabase belum dikonfigurasi. Silakan hubungi administrator.'
            );
            return;
        }

        loginInProgress = true;

        submitButton.disabled = true;
        submitButton.textContent = 'Memeriksa akun...';

        usernameInput.disabled = true;
        passwordInput.disabled = true;

        try {
            const result = await loginStudent(
                username,
                password
            );

            if (!result) {
                throw new Error('Login gagal. Periksa kembali akun Anda.');
            }

            if (typeof onSuccess === 'function') {
                await onSuccess(result);
            }

        } catch (error) {
            console.error('Student login error:', error);

            notifyError(
                error?.message ||
                'Login gagal. Periksa NIS dan password Anda.'
            );

        } finally {
            loginInProgress = false;

            if (submitButton.isConnected) {
                submitButton.disabled = false;
                submitButton.textContent = 'Masuk ke Sistem';
            }

            if (usernameInput.isConnected) {
                usernameInput.disabled = false;
                passwordInput.disabled = false;
            }
        }
    });

    usernameInput.focus();

    return page;
}

/**
 * Menghapus tampilan login siswa.
 */
export function destroyLoginSiswa(target) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container instanceof HTMLElement) {
        container.replaceChildren();
    }

    loginInProgress = false;
}
