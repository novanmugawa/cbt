import { APP_CONFIG } from '../../config/app-config.js';

/**
 * LOGIN PETUGAS
 * CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Hak akses:
 * - Admin
 * - Guru
 * - Proktor
 */

import { loginStaff } from '../../services/authService.js';
import { isSupabaseConfigured } from '../../services/supabase.js';
import {
    notifyError,
    notifyInfo
} from '../../components/Notification.js';

let loginInProgress = false;

const ALLOWED_ROLES = [
    'admin',
    'teacher',
    'proctor'
];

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
 * Memeriksa role petugas.
 */
function isAllowedStaff(profile) {
    return Boolean(
        profile &&
        ALLOWED_ROLES.includes(
            String(profile.role || '').toLowerCase()
        )
    );
}

/**
 * Membuat halaman login petugas.
 *
 * @param {HTMLElement|string} target
 * @param {Object} options
 * @returns {HTMLElement|null}
 */
export function renderLoginPetugas(target, options = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Login petugas: container tidak ditemukan.');
        return null;
    }

    const {
        onSuccess = null,
        onBack = null,
        onSwitch = null
    } = options;

    container.replaceChildren();

    const page = createElement(
        'section',
        'staff-login-page'
    );

    const card = createElement(
        'div',
        'staff-login-card'
    );

    // Logo aplikasi
    const logoWrapper = createElement(
        'div',
        'staff-login-logo'
    );

    const logo = document.createElement('img');

    logo.src = '/cbt-logo.svg';
    logo.alt = `Logo ${APP_CONFIG.name}`;

    logo.onerror = () => {
        logo.remove();
        logoWrapper.textContent = APP_CONFIG.productName;
    };

    logoWrapper.appendChild(logo);

    // Label petugas
    const badge = createElement(
        'div',
        'staff-login-badge',
        'AREA PETUGAS'
    );

    // Judul
    const heading = createElement(
        'h1',
        'staff-login-title',
        'Login Petugas'
    );

    const subtitle = createElement(
        'p',
        'staff-login-subtitle',
        'Masuk menggunakan akun resmi petugas asesmen.'
    );

    // Pemilih jenis akun
    const modeSwitch = createElement('div', 'login-mode-switch');
    modeSwitch.setAttribute('role', 'group');
    modeSwitch.setAttribute('aria-label', 'Pilih jenis login');
    const studentMode = document.createElement('button');
    studentMode.type = 'button';
    studentMode.className = 'login-mode-option';
    studentMode.textContent = 'Peserta';
    studentMode.setAttribute('aria-pressed', 'false');
    studentMode.addEventListener('click', () => { if (typeof onSwitch === 'function') onSwitch('student'); });
    const staffMode = document.createElement('button');
    staffMode.type = 'button';
    staffMode.className = 'login-mode-option is-active';
    staffMode.textContent = 'Petugas';
    staffMode.setAttribute('aria-pressed', 'true');
    modeSwitch.append(studentMode, staffMode);

    // Informasi role
    const roleInfo = createElement(
        'div',
        'staff-login-roles'
    );

    const roles = [
        { icon: '🛡️', label: 'Admin' },
        { icon: '📚', label: 'Guru' },
        { icon: '👁️', label: 'Proktor' }
    ];

    roles.forEach((role) => {
        const item = createElement(
            'div',
            'staff-login-role'
        );

        const icon = createElement(
            'span',
            'staff-login-role-icon',
            role.icon
        );

        const label = createElement(
            'span',
            'staff-login-role-label',
            role.label
        );

        item.append(icon, label);
        roleInfo.appendChild(item);
    });

    // Form login
    const form = document.createElement('form');

    form.className = 'staff-login-form';
    form.noValidate = true;

    // Email
    const emailGroup = createElement(
        'div',
        'staff-login-field'
    );

    const emailLabel = createElement(
        'label',
        '',
        'Email Petugas'
    );

    emailLabel.htmlFor = 'staff-email';

    const emailInput = document.createElement('input');

    emailInput.id = 'staff-email';
    emailInput.name = 'email';
    emailInput.type = 'email';
    emailInput.placeholder = 'nama@sekolah.sch.id';
    emailInput.autocomplete = 'username';
    emailInput.required = true;
    emailInput.maxLength = 254;

    emailGroup.append(
        emailLabel,
        emailInput
    );

    // Password
    const passwordGroup = createElement(
        'div',
        'staff-login-field'
    );

    const passwordLabel = createElement(
        'label',
        '',
        'Password'
    );

    passwordLabel.htmlFor = 'staff-password';

    const passwordWrapper = createElement(
        'div',
        'staff-password-wrapper'
    );

    const passwordInput = document.createElement('input');

    passwordInput.id = 'staff-password';
    passwordInput.name = 'password';
    passwordInput.type = 'password';
    passwordInput.placeholder = 'Masukkan password';
    passwordInput.autocomplete = 'current-password';
    passwordInput.required = true;
    passwordInput.maxLength = 128;

    const togglePassword = document.createElement('button');

    togglePassword.type = 'button';
    togglePassword.className = 'staff-password-toggle';
    togglePassword.innerHTML = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>";
    togglePassword.title = 'Tampilkan password';

    togglePassword.setAttribute(
        'aria-label',
        'Tampilkan password'
    );

    togglePassword.addEventListener('click', () => {
        const isHidden = passwordInput.type === 'password';

        passwordInput.type = isHidden
            ? 'text'
            : 'password';

        togglePassword.innerHTML = isHidden ? "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8\"/><path d=\"M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a15 15 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.4 0 2.7-.3 3.8-.8\"/></svg>" : "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>";
        togglePassword.title = isHidden ? 'Sembunyikan password' : 'Tampilkan password';

        togglePassword.setAttribute(
            'aria-label',
            isHidden
                ? 'Sembunyikan password'
                : 'Tampilkan password'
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

    // Tombol masuk
    const submitButton = document.createElement('button');

    submitButton.type = 'submit';
    submitButton.className = 'staff-login-submit';
    submitButton.textContent = 'Masuk ke Dashboard';

    // Informasi keamanan
    const securityInfo = createElement(
        'div',
        'staff-login-security',
        '🔒 Akses ini khusus untuk petugas yang memiliki akun resmi.'
    );

    // Tombol kembali
    const backButton = document.createElement('button');

    backButton.type = 'button';
    backButton.className = 'staff-login-back';
    backButton.textContent = '← Kembali ke Halaman Utama';

    backButton.addEventListener('click', () => {
        if (typeof onBack === 'function') {
            onBack();
        }
    });

    // Footer
    const footer = createElement(
        'div',
        'staff-login-footer',
        'CBT ASTS • SMK Muhammadiyah 3 Wates'
    );

    form.append(
        emailGroup,
        passwordGroup,
        submitButton,
        securityInfo
    );

    card.append(
        logoWrapper,
        badge,
        heading,
        subtitle,
        modeSwitch,
        roleInfo,
        form,
        backButton,
        footer
    );

    page.appendChild(card);
    container.appendChild(page);

    /**
     * Proses autentikasi petugas.
     */
    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (loginInProgress) return;

        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (!email) {
            notifyInfo('Silakan masukkan email petugas.');
            emailInput.focus();
            return;
        }

        if (!emailInput.checkValidity()) {
            notifyInfo('Format email tidak valid.');
            emailInput.focus();
            return;
        }

        if (!password) {
            notifyInfo('Silakan masukkan password.');
            passwordInput.focus();
            return;
        }

        if (!isSupabaseConfigured) {
            notifyError(
                'Koneksi Supabase belum dikonfigurasi.'
            );
            return;
        }

        loginInProgress = true;

        submitButton.disabled = true;
        submitButton.textContent = 'Memverifikasi akun...';

        emailInput.disabled = true;
        passwordInput.disabled = true;

        try {
            const result = await loginStaff(
                email,
                password
            );

            if (!result || !result.profile) {
                throw new Error(
                    'Data profil petugas tidak ditemukan.'
                );
            }

            const profile = result.profile;

            if (!isAllowedStaff(profile)) {
                throw new Error(
                    'Akun ini tidak memiliki hak akses sebagai petugas.'
                );
            }

            if (profile.is_active === false) {
                throw new Error(
                    'Akun petugas sedang tidak aktif. Hubungi administrator.'
                );
            }

            if (typeof onSuccess === 'function') {
                await onSuccess(result);
            }

        } catch (error) {
            console.error('Staff login error:', error);

            notifyError(
                error?.message ||
                'Login petugas gagal. Periksa kembali akun Anda.'
            );

        } finally {
            loginInProgress = false;

            if (submitButton.isConnected) {
                submitButton.disabled = false;
                submitButton.textContent = 'Masuk ke Dashboard';
            }

            if (emailInput.isConnected) {
                emailInput.disabled = false;
                passwordInput.disabled = false;
            }
        }
    });

    emailInput.focus();

    return page;
}

/**
 * Menghapus halaman login petugas.
 */
export function destroyLoginPetugas(target) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container instanceof HTMLElement) {
        container.replaceChildren();
    }

    loginInProgress = false;
}
