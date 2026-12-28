
const escapeHTML = value =>
    String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);

const ROLE_LABELS = {
    admin: 'Administrator',
    teacher: 'Guru',
    proctor: 'Proktor',
    student: 'Peserta'
};

const STATUS_LABELS = {
    active: 'Aktif',
    inactive: 'Nonaktif'
};

const normalizeAccount = account => ({
    id: account.id,
    profile_id: account.profile_id || account.id,
    full_name: account.full_name || account.name || '',
    username: account.username || '',
    email: account.email || '',
    role: account.role || 'student',
    is_active: account.is_active !== false,
    identity_number: account.identity_number || account.nis || account.nip || '',
    class_name: account.class_name || '',
    phone: account.phone || ''
});

export const renderManajemenAkun = (target, {
    accounts = [],
    classes = [],
    loading = false,
    onAdd,
    onUpdate,
    onDelete,
    onToggleStatus,
    onResetPassword,
    onRefresh,
    onBack
} = {}) => {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) return;

    let accountList = accounts.map(normalizeAccount);
    let searchText = '';
    let roleFilter = 'all';
    let statusFilter = 'all';
    let selectedAccountId = '';
    let busy = false;

    const getFilteredAccounts = () => accountList.filter(account => {
        const keyword = searchText.toLowerCase();

        const matchesSearch = !keyword || [
            account.full_name,
            account.username,
            account.email,
            account.identity_number,
            account.class_name
        ].some(value => String(value || '').toLowerCase().includes(keyword));

        const matchesRole = roleFilter === 'all' || account.role === roleFilter;

        const matchesStatus = statusFilter === 'all' ||
            (statusFilter === 'active' && account.is_active) ||
            (statusFilter === 'inactive' && !account.is_active);

        return matchesSearch && matchesRole && matchesStatus;
    });

    const renderStats = () => {
        const stats = {
            total: accountList.length,
            admin: accountList.filter(item => item.role === 'admin').length,
            teacher: accountList.filter(item => item.role === 'teacher').length,
            proctor: accountList.filter(item => item.role === 'proctor').length,
            student: accountList.filter(item => item.role === 'student').length,
            active: accountList.filter(item => item.is_active).length,
            inactive: accountList.filter(item => !item.is_active).length
        };

        const statsContainer = container.querySelector('.cbt-account-stats');
        if (!statsContainer) return;

        statsContainer.innerHTML = `
            <div class="cbt-account-stat">
                <span>Total Akun</span>
                <strong>${stats.total}</strong>
            </div>
            <div class="cbt-account-stat">
                <span>Administrator</span>
                <strong>${stats.admin}</strong>
            </div>
            <div class="cbt-account-stat">
                <span>Guru</span>
                <strong>${stats.teacher}</strong>
            </div>
            <div class="cbt-account-stat">
                <span>Proktor</span>
                <strong>${stats.proctor}</strong>
            </div>
            <div class="cbt-account-stat">
                <span>Peserta</span>
                <strong>${stats.student}</strong>
            </div>
            <div class="cbt-account-stat">
                <span>Akun Aktif</span>
                <strong>${stats.active}</strong>
            </div>
        `;
    };

    const renderTable = () => {
        const tableBody = container.querySelector('.cbt-account-table-body');
        const mobileList = container.querySelector('.cbt-account-mobile-list');
        const filtered = getFilteredAccounts();

        container.querySelector('.cbt-account-result-count').textContent =
            `${filtered.length} akun ditemukan`;

        if (!filtered.length) {
            tableBody.innerHTML = `
                <tr><td colspan="7" class="cbt-account-empty">
                    Tidak ada akun yang sesuai dengan pencarian.
                </td></tr>
            `;
            mobileList.innerHTML = `
                <div class="cbt-account-empty">
                    Tidak ada akun yang sesuai dengan pencarian.
                </div>
            `;
            return;
        }

        tableBody.innerHTML = filtered.map(account => `
            <tr>
                <td>
                    <div class="cbt-account-person">
                        <div class="cbt-account-avatar">
                            ${escapeHTML((account.full_name || '?').charAt(0).toUpperCase())}
                        </div>
                        <div>
                            <strong>${escapeHTML(account.full_name)}</strong>
                            <small>${escapeHTML(account.identity_number || account.username || '-')}</small>
                        </div>
                    </div>
                </td>
                <td>${escapeHTML(ROLE_LABELS[account.role] || account.role)}</td>
                <td>${escapeHTML(account.username || '-')}</td>
                <td>${escapeHTML(account.email || '-')}</td>
                <td>
                    <span class="cbt-account-status ${account.is_active ? 'active' : 'inactive'}">
                        ${account.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                </td>
                <td>${escapeHTML(account.class_name || '-')}</td>
                <td>
                    <div class="cbt-account-actions">
                        ${typeof onUpdate === 'function' ? `<button type="button" data-action="edit" data-id="${escapeHTML(account.id)}">Edit</button>` : ''}
                        ${typeof onResetPassword === 'function' ? `<button type="button" data-action="reset" data-id="${escapeHTML(account.id)}">Reset Password</button>` : ''}
                        ${typeof onToggleStatus === 'function' ? `<button type="button" data-action="toggle" data-id="${escapeHTML(account.id)}">${account.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>` : ''}
                        ${typeof onDelete === 'function' ? `<button type="button" data-action="delete" data-id="${escapeHTML(account.id)}">Hapus Permanen</button>` : ''}
                    </div>
                </td>
            </tr>
        `).join('');

        mobileList.innerHTML = filtered.map(account => `
            <article class="cbt-account-mobile-card">
                <div class="cbt-account-mobile-heading">
                    <div class="cbt-account-person">
                        <div class="cbt-account-avatar">
                            ${escapeHTML((account.full_name || '?').charAt(0).toUpperCase())}
                        </div>
                        <div>
                            <strong>${escapeHTML(account.full_name)}</strong>
                            <small>${escapeHTML(ROLE_LABELS[account.role] || account.role)}</small>
                        </div>
                    </div>
                    <span class="cbt-account-status ${account.is_active ? 'active' : 'inactive'}">
                        ${account.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                </div>
                <div class="cbt-account-mobile-details">
                    <span>Identitas: ${escapeHTML(account.identity_number || '-')}</span>
                    <span>Username: ${escapeHTML(account.username || '-')}</span>
                    <span>Email: ${escapeHTML(account.email || '-')}</span>
                    <span>Kelas: ${escapeHTML(account.class_name || '-')}</span>
                </div>
                <div class="cbt-account-actions">
                    ${typeof onUpdate === 'function' ? `<button type="button" data-action="edit" data-id="${escapeHTML(account.id)}">Edit</button>` : ''}
                    ${typeof onResetPassword === 'function' ? `<button type="button" data-action="reset" data-id="${escapeHTML(account.id)}">Reset Password</button>` : ''}
                    ${typeof onToggleStatus === 'function' ? `<button type="button" data-action="toggle" data-id="${escapeHTML(account.id)}">${account.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>` : ''}
                    ${typeof onDelete === 'function' ? `<button type="button" data-action="delete" data-id="${escapeHTML(account.id)}">Hapus Permanen</button>` : ''}
                </div>
            </article>
        `).join('');
    };

    const renderAccountForm = account => {
        selectedAccountId = account?.id || '';

        const formContainer = container.querySelector('.cbt-account-form');
        formContainer.hidden = false;

        const isEdit = Boolean(account);

        formContainer.innerHTML = `
            <div class="cbt-account-form-heading">
                <div>
                    <span class="cbt-account-eyebrow">MANAJEMEN PENGGUNA</span>
                    <h3>${isEdit ? 'Edit Data Akun' : 'Tambah Akun Baru'}</h3>
                </div>
                <button type="button" class="cbt-account-close">Tutup</button>
            </div>

            <form class="cbt-account-data-form">
                <div class="cbt-account-form-grid">
                    <label class="cbt-account-field">
                        Nama Lengkap *
                        <input name="full_name" required maxlength="120"
                            value="${escapeHTML(account?.full_name || '')}"
                            placeholder="Masukkan nama lengkap">
                    </label>

                    <label class="cbt-account-field">
                        Peran Akun *
                        <select name="role" required>
                            ${Object.entries(ROLE_LABELS).filter(([value]) => value !== 'student').map(([value, label]) => `
                                <option value="${value}"
                                    ${account?.role === value || (!account && value === 'proctor') ? 'selected' : ''}>
                                    ${label}
                                </option>
                            `).join('')}
                        </select>
                    </label>

                    <label class="cbt-account-field">
                        Password Awal *
                        <input type="password" name="password" minlength="8" maxlength="72"
                            ${isEdit ? 'disabled' : 'required'}
                            autocomplete="new-password"
                            placeholder="${isEdit ? 'Gunakan Reset Password untuk mengganti' : 'Minimal 8 karakter'}">
                        <small>Password awal diberikan kepada petugas secara langsung.</small>
                    </label>

                    <label class="cbt-account-field">
                        Username
                        <input name="username" maxlength="50"
                            value="${escapeHTML(account?.username || '')}"
                            placeholder="Username untuk login">
                        <small>Terutama digunakan untuk akun peserta.</small>
                    </label>

                    <label class="cbt-account-field">
                        Email
                        <input type="email" name="email" maxlength="150"
                            value="${escapeHTML(account?.email || '')}"
                            placeholder="nama@sekolah.sch.id">
                    </label>

                    <label class="cbt-account-field">
                        NIS / NIP / Nomor Identitas
                        <input name="identity_number" maxlength="40"
                            value="${escapeHTML(account?.identity_number || '')}"
                            placeholder="Nomor identitas">
                    </label>

                    <label class="cbt-account-field">
                        Nomor HP
                        <input name="phone" maxlength="25"
                            value="${escapeHTML(account?.phone || '')}"
                            placeholder="Nomor telepon">
                    </label>

                    <label class="cbt-account-field cbt-account-class-field">
                        Kelas
                        <select name="class_id">
                            <option value="">Tidak ditentukan</option>
                            ${classes.map(item => `
                                <option value="${escapeHTML(item.id)}"
                                    ${String(account?.class_id || '') === String(item.id) ? 'selected' : ''}>
                                    ${escapeHTML(item.name)}
                                </option>
                            `).join('')}
                        </select>
                        <small>Umumnya hanya diisi untuk akun peserta.</small>
                    </label>

                    <label class="cbt-account-field">
                        Status Akun
                        <select name="is_active">
                            <option value="true" ${account?.is_active !== false ? 'selected' : ''}>Aktif</option>
                            <option value="false" ${account?.is_active === false ? 'selected' : ''}>Nonaktif</option>
                        </select>
                    </label>
                </div>

                <div class="cbt-account-security-note">
                    <strong>Informasi keamanan akun</strong>
                    <p>
                        Password diproses oleh Supabase Auth melalui Edge Function.
                        Password tidak disimpan pada tabel profil. Untuk mengganti password akun lama,
                        gunakan fitur Reset Password.
                    </p>
                </div>

                <div class="cbt-account-form-error" aria-live="polite"></div>

                <div class="cbt-account-form-actions">
                    <button type="button" class="cbt-account-cancel">Batal</button>
                    <button type="submit" class="cbt-account-save">
                        ${isEdit ? 'Simpan Perubahan' : 'Buat Akun'}
                    </button>
                </div>
            </form>
        `;

        formContainer.querySelector('.cbt-account-close')
            .addEventListener('click', closeAccountForm);

        formContainer.querySelector('.cbt-account-cancel')
            .addEventListener('click', closeAccountForm);

        formContainer.querySelector('.cbt-account-data-form')
            .addEventListener('submit', saveAccount);
    };

    const closeAccountForm = () => {
        const form = container.querySelector('.cbt-account-form');
        form.hidden = true;
        selectedAccountId = '';
    };

    async function saveAccount(event) {
        event.preventDefault();

        if (busy) return;

        const form = event.currentTarget;
        const data = new FormData(form);
        const role = String(data.get('role') || '');
        const password = String(data.get('password') || '');

        const accountData = {
            password,
            full_name: String(data.get('full_name') || '').trim(),
            role,
            username: String(data.get('username') || '').trim() || null,
            email: String(data.get('email') || '').trim() || null,
            identity_number: String(data.get('identity_number') || '').trim() || null,
            phone: String(data.get('phone') || '').trim() || null,
            class_id: String(data.get('class_id') || '') || null,
            is_active: data.get('is_active') === 'true'
        };

        const errors = [];

        if (accountData.full_name.length < 3) {
            errors.push('Nama lengkap minimal 3 karakter.');
        }

        if (!ROLE_LABELS[role]) {
            errors.push('Peran akun tidak valid.');
        }

        if (role === 'student') {
            errors.push('Pembuatan akun Peserta dilakukan melalui menu Data Siswa.');
        }
        if (!selectedAccountId && password.length < 8) {
            errors.push('Password awal minimal 8 karakter.');
        }

        if (!accountData.email) {
            errors.push('Email wajib diisi untuk akun petugas.');
        }
        if (!accountData.username) {
            errors.push('Username wajib diisi untuk akun petugas.');
        }

        if (accountData.email &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountData.email)) {
            errors.push('Format email tidak valid.');
        }

        if (accountData.username &&
            !/^[a-zA-Z0-9._-]{4,30}$/.test(accountData.username)) {
            errors.push('Username harus 4–30 karakter dan hanya menggunakan huruf, angka, titik, garis bawah, atau tanda hubung.');
        }

        const errorBox = form.querySelector('.cbt-account-form-error');

        if (errors.length) {
            errorBox.innerHTML = `
                <div class="cbt-account-error">
                    <ul>${errors.map(error => `<li>${escapeHTML(error)}</li>`).join('')}</ul>
                </div>
            `;
            return;
        }

        busy = true;
        const saveButton = form.querySelector('.cbt-account-save');
        saveButton.disabled = true;
        saveButton.textContent = 'Memproses...';

        try {
            let result;

            if (selectedAccountId) {
                if (typeof onUpdate !== 'function') {
                    throw new Error('Fungsi update akun belum dihubungkan.');
                }
                result = await onUpdate(selectedAccountId, accountData);
            } else {
                if (typeof onAdd !== 'function') {
                    throw new Error('Fungsi pembuatan akun belum dihubungkan.');
                }
                result = await onAdd(accountData);
            }

            if (result === false || result?.success === false) {
                throw new Error(result?.message || 'Gagal menyimpan akun.');
            }

            errorBox.innerHTML = `
                <div class="cbt-account-success">
                    ${selectedAccountId ? 'Perubahan akun berhasil disimpan.' : 'Permintaan pembuatan akun berhasil diproses.'}
                </div>
            `;

            if (typeof onRefresh === 'function') {
                const refreshed = await onRefresh();
                if (Array.isArray(refreshed)) {
                    accountList = refreshed.map(normalizeAccount);
                }
            }

            closeAccountForm();
            renderStats();
            renderTable();
        } catch (error) {
            errorBox.innerHTML = `
                <div class="cbt-account-error">${escapeHTML(error.message || 'Terjadi kesalahan.')}</div>
            `;
        } finally {
            busy = false;
            saveButton.disabled = false;
            saveButton.textContent = selectedAccountId ? 'Simpan Perubahan' : 'Buat Akun';
        }
    }

    const handleAccountAction = async event => {
        const button = event.target.closest('button[data-action]');
        if (!button) return;

        const account = accountList.find(item =>
            String(item.id) === String(button.dataset.id)
        );

        if (!account) return;

        const action = button.dataset.action;

        if (action === 'edit') {
            renderAccountForm(account);
            return;
        }

        if (action === 'toggle') {
            const nextStatus = !account.is_active;
            const actionText = nextStatus ? 'mengaktifkan' : 'menonaktifkan';

            if (!window.confirm(
                `Apakah Anda yakin ingin ${actionText} akun ${account.full_name}?`
            )) return;

            if (typeof onToggleStatus !== 'function') {
                window.alert('Fungsi perubahan status belum dihubungkan.');
                return;
            }

            try {
                const result = await onToggleStatus(account.id, nextStatus);

                if (result === false || result?.success === false) {
                    throw new Error(result?.message || 'Gagal mengubah status akun.');
                }

                account.is_active = nextStatus;
                renderStats();
                renderTable();
            } catch (error) {
                window.alert(error.message || 'Terjadi kesalahan.');
            }

            return;
        }

        if (action === 'delete') {
            if (typeof onDelete !== 'function') return;
            if (account.is_active) {
                window.alert('Nonaktifkan akun terlebih dahulu sebelum menghapus permanen.');
                return;
            }
            const confirmed = window.confirm(
                `PERINGATAN: Akun ${account.full_name} akan dihapus permanen. Tindakan ini tidak dapat dibatalkan. Riwayat yang masih terkait akan membuat penghapusan ditolak. Lanjutkan?`
            );
            if (!confirmed) return;
            button.disabled = true;
            button.textContent = 'Menghapus...';
            try {
                const result = await onDelete(account.id);
                if (result === false || result?.success === false) {
                    throw new Error(result?.message || 'Penghapusan akun gagal.');
                }
                if (typeof onRefresh === 'function') {
                    const refreshed = await onRefresh();
                    if (Array.isArray(refreshed)) accountList = refreshed.map(normalizeAccount);
                }
                renderStats();
                renderTable();
                window.alert(result?.message || 'Akun berhasil dihapus permanen.');
            } catch (error) {
                window.alert(error.message || 'Terjadi kesalahan saat menghapus akun.');
                button.disabled = false;
                button.textContent = 'Hapus Permanen';
            }
            return;
        }

        if (action === 'reset') {
            if (typeof onResetPassword !== 'function') return;
            const newPassword = window.prompt(`Masukkan password baru untuk ${account.full_name} (minimal 8 karakter):`);
            if (newPassword === null) return;
            if (newPassword.length < 8 || newPassword.length > 72) {
                window.alert('Password harus 8–72 karakter.');
                return;
            }
            const confirmPassword = window.prompt('Ulangi password baru untuk konfirmasi:');
            if (confirmPassword === null) return;
            if (newPassword !== confirmPassword) {
                window.alert('Konfirmasi password tidak sama. Reset dibatalkan.');
                return;
            }
            if (!window.confirm(`Reset password akun ${account.full_name} sekarang?`)) return;

            button.disabled = true;
            button.textContent = 'Memproses...';
            try {
                const result = await onResetPassword(account.id, newPassword);

                if (result === false || result?.success === false) {
                    throw new Error(result?.message || 'Reset password gagal.');
                }

                window.alert(result?.message || 'Password akun berhasil diperbarui.');
            } catch (error) {
                window.alert(error.message || 'Terjadi kesalahan saat reset password.');
            } finally {
                button.disabled = false;
                button.textContent = 'Reset Password';
            }
        }
    };

    container.innerHTML = `
        <section class="cbt-account-management">
            <div class="cbt-account-page-header">
                <div>
                    <span class="cbt-account-eyebrow">ADMINISTRATOR</span>
                    <h2>Manajemen Akun</h2>
                    <p>Kelola akun petugas Admin, Guru, dan Proktor CBT ASTS.</p>
                </div>
                <div class="cbt-account-header-actions">
                    <button type="button" class="cbt-account-back">Kembali</button>
                    <button type="button" class="cbt-account-add">+ Tambah Akun</button>
                </div>
            </div>

            <div class="cbt-account-security-banner">
                <strong>Keamanan akun:</strong>
                Password dan perubahan hak akses harus diproses oleh backend.
                Jangan pernah menyimpan password dalam tabel profil atau kode frontend.
            </div>

            <div class="cbt-account-stats"></div>

            <div class="cbt-account-panel">
                <div class="cbt-account-toolbar">
                    <div>
                        <h3>Daftar Pengguna</h3>
                        <p class="cbt-account-result-count">0 akun ditemukan</p>
                    </div>
                    <button type="button" class="cbt-account-refresh">Muat Ulang</button>
                </div>

                <div class="cbt-account-filters">
                    <input type="search" class="cbt-account-search"
                        placeholder="Cari nama, username, email, NIS/NIP...">

                    <select class="cbt-account-role-filter">
                        <option value="all">Semua Peran</option>
                        <option value="admin">Administrator</option>
                        <option value="teacher">Guru</option>
                        <option value="proctor">Proktor</option>
                        
                    </select>

                    <select class="cbt-account-status-filter">
                        <option value="all">Semua Status</option>
                        <option value="active">Aktif</option>
                        <option value="inactive">Nonaktif</option>
                    </select>
                </div>

                <div class="cbt-account-table-wrap">
                    <table class="cbt-account-table">
                        <thead>
                            <tr>
                                <th>Nama Pengguna</th>
                                <th>Peran</th>
                                <th>Username</th>
                                <th>Email</th>
                                <th>Status</th>
                                <th>Kelas</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody class="cbt-account-table-body">
                            ${loading ? '<tr><td colspan="7">Memuat akun...</td></tr>' : ''}
                        </tbody>
                    </table>
                </div>

                <div class="cbt-account-mobile-list"></div>
            </div>

            <div class="cbt-account-form" hidden></div>
        </section>
    `;

    container.querySelector('.cbt-account-back')
        .addEventListener('click', () => {
            if (typeof onBack === 'function') onBack();
        });

    container.querySelector('.cbt-account-add')
        .addEventListener('click', () => renderAccountForm());

    container.querySelector('.cbt-account-search')
        .addEventListener('input', event => {
            searchText = event.target.value.trim();
            renderTable();
        });

    container.querySelector('.cbt-account-role-filter')
        .addEventListener('change', event => {
            roleFilter = event.target.value;
            renderTable();
        });

    container.querySelector('.cbt-account-status-filter')
        .addEventListener('change', event => {
            statusFilter = event.target.value;
            renderTable();
        });

    container.querySelector('.cbt-account-refresh')
        .addEventListener('click', async event => {
            const button = event.currentTarget;
            button.disabled = true;
            button.textContent = 'Memuat...';

            try {
                if (typeof onRefresh === 'function') {
                    const refreshed = await onRefresh();
                    if (Array.isArray(refreshed)) {
                        accountList = refreshed.map(normalizeAccount);
                    }
                }

                renderStats();
                renderTable();
            } catch (error) {
                window.alert(error.message || 'Gagal memuat data akun.');
            } finally {
                button.disabled = false;
                button.textContent = 'Muat Ulang';
            }
        });

    container.querySelector('.cbt-account-table-body')
        .addEventListener('click', handleAccountAction);

    container.querySelector('.cbt-account-mobile-list')
        .addEventListener('click', handleAccountAction);

    renderStats();
    renderTable();
};

export const destroyManajemenAkun = target => {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container) container.innerHTML = '';
};

export default renderManajemenAkun;
