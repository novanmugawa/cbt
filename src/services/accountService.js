
import { supabase, isSupabaseConfigured } from './supabase.js';

/**
 * ACCOUNT SERVICE
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Semua operasi sensitif akun dilakukan melalui
 * Supabase Edge Functions.
 *
 * Jangan pernah menaruh SUPABASE_SERVICE_ROLE_KEY
 * di dalam kode frontend.
 */

const ACCOUNT_FUNCTIONS = {
    LIST: 'admin-list-accounts',
    CREATE: 'admin-create-account',
    UPDATE: 'admin-update-account',
    DELETE: 'admin-delete-account',
    TOGGLE_STATUS: 'admin-toggle-account-status',
    RESET_PASSWORD: 'admin-reset-password',
    CHANGE_ROLE: 'admin-change-account-role'
};

const ALLOWED_ROLES = [
    'admin',
    'teacher',
    'proctor',
    'student'
];

/**
 * Memastikan Supabase sudah dikonfigurasi.
 */
function ensureSupabase() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error(
            'Supabase belum dikonfigurasi. Periksa file .env.'
        );
    }
}

/**
 * Memanggil Supabase Edge Function.
 */
async function callAccountFunction(functionName, payload = {}) {
    ensureSupabase();

    const { data, error } = await supabase.functions.invoke(
        functionName,
        {
            body: payload
        }
    );

    if (error) {
        console.error(
            `Account function error (${functionName}):`,
            error
        );

        throw new Error(
            error.message || 'Gagal menghubungi layanan akun.'
        );
    }

    if (!data) {
        throw new Error('Server tidak memberikan respons.');
    }

    if (data.success === false) {
        throw new Error(
            data.message || 'Operasi akun gagal.'
        );
    }

    return data;
}

/**
 * Validasi role akun.
 */
function validateRole(role) {
    if (!ALLOWED_ROLES.includes(role)) {
        throw new Error('Jenis akun tidak valid.');
    }

    return true;
}

/**
 * Validasi ID akun.
 */
function validateAccountId(accountId) {
    if (
        accountId === undefined ||
        accountId === null ||
        String(accountId).trim() === ''
    ) {
        throw new Error('ID akun tidak valid.');
    }

    return true;
}

/**
 * Normalisasi data akun.
 */
function normalizeAccount(account = {}) {
    return {
        id: account.id || account.profile_id || '',
        profile_id: account.profile_id || account.id || '',
        full_name: account.full_name || '',
        username: account.username || '',
        email: account.email || '',
        role: account.role || '',
        identity_number:
            account.identity_number ||
            account.nis ||
            account.nip ||
            '',
        nis: account.nis || '',
        nip: account.nip || '',
        class_id: account.class_id || null,
        class_name: account.class_name || '',
        phone: account.phone || '',
        is_active: account.is_active !== false,
        created_at: account.created_at || null,
        updated_at: account.updated_at || null
    };
}

/**
 * Mengambil seluruh akun.
 *
 * Filter:
 * - role
 * - status
 * - pencarian
 * - halaman
 */
export async function getAccounts(options = {}) {
    const {
        role = 'all',
        status = 'all',
        search = '',
        page = 1,
        limit = 50
    } = options;

    const payload = {
        role,
        status,
        search: String(search).trim(),
        page: Math.max(1, Number(page) || 1),
        limit: Math.min(100, Math.max(1, Number(limit) || 50))
    };

    if (role !== 'all') {
        validateRole(role);
    }

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.LIST,
        payload
    );

    const accounts = Array.isArray(result.accounts)
        ? result.accounts
        : [];

    return {
        accounts: accounts.map(normalizeAccount),
        total: Number(result.total || accounts.length),
        page: payload.page,
        limit: payload.limit,
        totalPages: Number(result.total_pages || 1)
    };
}

/**
 * Mengambil akun berdasarkan role.
 */
export async function getAccountsByRole(role, options = {}) {
    validateRole(role);

    const result = await getAccounts({
        ...options,
        role
    });

    return result.accounts;
}

/**
 * Mengambil akun berdasarkan ID.
 */
export async function getAccountById(accountId) {
    validateAccountId(accountId);

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.LIST,
        {
            account_id: accountId,
            limit: 1
        }
    );

    const account = result.account ||
        (Array.isArray(result.accounts)
            ? result.accounts[0]
            : null);

    if (!account) {
        throw new Error('Akun tidak ditemukan.');
    }

    return normalizeAccount(account);
}

/**
 * Membuat akun baru.
 *
 * Role yang didukung:
 * - admin
 * - teacher
 * - proctor
 * - student
 *
 * Pembuatan akun Auth dan profil harus dilakukan
 * di Edge Function, bukan langsung dari browser.
 */
export async function createAccount(accountData) {
    if (!accountData || typeof accountData !== 'object') {
        throw new Error('Data akun tidak valid.');
    }

    const {
        full_name,
        role,
        username,
        email,
        password,
        identity_number,
        phone,
        class_id,
        is_active = true
    } = accountData;

    if (!String(full_name || '').trim()) {
        throw new Error('Nama lengkap wajib diisi.');
    }

    validateRole(role);

    if (role === 'student' && !String(username || '').trim()) {
        throw new Error('Username peserta wajib diisi.');
    }

    if (role !== 'student' && !String(email || '').trim()) {
        throw new Error('Email petugas wajib diisi.');
    }

    if (!String(password || '').trim()) {
        throw new Error('Kata sandi awal wajib diisi.');
    }

    if (password.length < 8) {
        throw new Error(
            'Kata sandi minimal terdiri dari 8 karakter.'
        );
    }

    if (role === 'student' && !class_id) {
        throw new Error('Kelas peserta wajib dipilih.');
    }

    const payload = {
        full_name: String(full_name).trim(),
        role,
        username: username
            ? String(username).trim()
            : null,
        email: email
            ? String(email).trim().toLowerCase()
            : null,
        password,
        identity_number: identity_number
            ? String(identity_number).trim()
            : null,
        phone: phone
            ? String(phone).trim()
            : null,
        class_id: class_id || null,
        is_active: Boolean(is_active)
    };

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.CREATE,
        payload
    );

    return {
        success: true,
        message: result.message || 'Akun berhasil dibuat.',
        account: result.account
            ? normalizeAccount(result.account)
            : null
    };
}

/**
 * Memperbarui informasi akun.
 *
 * Password tidak diperbarui melalui fungsi ini.
 * Gunakan resetAccountPassword().
 */
export async function updateAccount(accountId, accountData) {
    validateAccountId(accountId);

    if (!accountData || typeof accountData !== 'object') {
        throw new Error('Data perubahan akun tidak valid.');
    }

    if (accountData.role) {
        validateRole(accountData.role);
    }

    const payload = {
        account_id: accountId,
        full_name: accountData.full_name,
        username: accountData.username,
        email: accountData.email,
        identity_number: accountData.identity_number,
        phone: accountData.phone,
        class_id: accountData.class_id,
        role: accountData.role,
        is_active: accountData.is_active
    };

    // Hilangkan properti yang tidak dikirim.
    Object.keys(payload).forEach((key) => {
        if (payload[key] === undefined) {
            delete payload[key];
        }
    });

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.UPDATE,
        payload
    );

    return {
        success: true,
        message: result.message || 'Data akun berhasil diperbarui.',
        account: result.account
            ? normalizeAccount(result.account)
            : null
    };
}

/**
 * Mengaktifkan atau menonaktifkan akun.
 */
export async function setAccountStatus(accountId, isActive) {
    validateAccountId(accountId);

    if (typeof isActive !== 'boolean') {
        throw new Error('Status akun harus berupa aktif atau nonaktif.');
    }

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.TOGGLE_STATUS,
        {
            account_id: accountId,
            is_active: isActive
        }
    );

    return {
        success: true,
        message: result.message ||
            (isActive
                ? 'Akun berhasil diaktifkan.'
                : 'Akun berhasil dinonaktifkan.'),
        account: result.account
            ? normalizeAccount(result.account)
            : null
    };
}

/**
 * Mengaktifkan akun.
 */
export async function activateAccount(accountId) {
    return setAccountStatus(accountId, true);
}

/**
 * Menonaktifkan akun.
 */
export async function deactivateAccount(accountId) {
    return setAccountStatus(accountId, false);
}

/**
 * Mengubah role akun.
 *
 * Perubahan role harus divalidasi kembali
 * oleh Edge Function.
 */
export async function changeAccountRole(accountId, newRole) {
    validateAccountId(accountId);
    validateRole(newRole);

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.CHANGE_ROLE,
        {
            account_id: accountId,
            role: newRole
        }
    );

    return {
        success: true,
        message: result.message || 'Role akun berhasil diubah.',
        account: result.account
            ? normalizeAccount(result.account)
            : null
    };
}

/**
 * Reset kata sandi akun.
 *
 * Kata sandi baru dikirim melalui koneksi HTTPS
 * dan diproses di sisi server.
 */
export async function resetAccountPassword(
    accountId,
    newPassword
) {
    validateAccountId(accountId);

    if (!String(newPassword || '').trim()) {
        throw new Error('Kata sandi baru wajib diisi.');
    }

    if (newPassword.length < 8) {
        throw new Error(
            'Kata sandi baru minimal 8 karakter.'
        );
    }

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.RESET_PASSWORD,
        {
            account_id: accountId,
            new_password: newPassword
        }
    );

    return {
        success: true,
        message: result.message ||
            'Kata sandi berhasil diperbarui.'
    };
}

/**
 * Menghapus akun.
 *
 * Edge Function wajib memeriksa relasi akun,
 * riwayat ujian, dan hak akses sebelum menghapus.
 */
export async function deleteAccount(accountId) {
    validateAccountId(accountId);

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.DELETE,
        {
            account_id: accountId
        }
    );

    return {
        success: true,
        message: result.message || 'Akun berhasil dihapus.'
    };
}

/**
 * Mengambil ringkasan jumlah akun.
 */
export async function getAccountStatistics() {
    const [admins, teachers, proctors, students] =
        await Promise.all([
            getAccounts({ role: 'admin', limit: 1 }),
            getAccounts({ role: 'teacher', limit: 1 }),
            getAccounts({ role: 'proctor', limit: 1 }),
            getAccounts({ role: 'student', limit: 1 })
        ]);

    return {
        totalAdmins: admins.total,
        totalTeachers: teachers.total,
        totalProctors: proctors.total,
        totalStudents: students.total,
        totalAccounts:
            admins.total +
            teachers.total +
            proctors.total +
            students.total
    };
}

/**
 * Mengambil daftar akun aktif.
 */
export async function getActiveAccounts(role = 'all') {
    if (role !== 'all') {
        validateRole(role);
    }

    const result = await getAccounts({
        role,
        status: 'active',
        limit: 100
    });

    return result.accounts;
}

/**
 * Mengambil daftar akun nonaktif.
 */
export async function getInactiveAccounts(role = 'all') {
    if (role !== 'all') {
        validateRole(role);
    }

    const result = await getAccounts({
        role,
        status: 'inactive',
        limit: 100
    });

    return result.accounts;
}

/**
 * Mengecek apakah username telah digunakan.
 *
 * Pemeriksaan akhir tetap wajib dilakukan
 * di Edge Function saat membuat akun.
 */
export async function isUsernameAvailable(username) {
    const value = String(username || '').trim();

    if (!value) {
        throw new Error('Username wajib diisi.');
    }

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.LIST,
        {
            check_username: value
        }
    );

    return result.available === true;
}

/**
 * Mengecek apakah email telah digunakan.
 */
export async function isEmailAvailable(email) {
    const value = String(email || '').trim().toLowerCase();

    if (!value) {
        throw new Error('Email wajib diisi.');
    }

    const result = await callAccountFunction(
        ACCOUNT_FUNCTIONS.LIST,
        {
            check_email: value
        }
    );

    return result.available === true;
}

/**
 * Menghapus sesi login akun yang sedang digunakan.
 */
export async function logoutAccount() {
    ensureSupabase();

    const { error } = await supabase.auth.signOut();

    if (error) {
        throw new Error(
            error.message || 'Gagal keluar dari akun.'
        );
    }

    return {
        success: true,
        message: 'Berhasil keluar dari sistem.'
    };
}
