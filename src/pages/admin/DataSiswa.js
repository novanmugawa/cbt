
/**
 * DATA SISWA - CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Fungsi:
 * - Daftar siswa
 * - Pencarian dan filter
 * - Tambah dan edit siswa
 * - Hapus siswa
 * - Aktivasi akun
 * - Persiapan integrasi impor Excel
 *
 * Data diambil dari pemanggil melalui options.students.
 * Operasi database dilakukan melalui callback.
 */

let dataSiswaCleanup = null;

const siswaEscape = (value) => {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
};

const siswaInitials = (name) => {
    return String(name || 'S')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0).toUpperCase())
        .join('');
};

const siswaStatus = (active) => {
    return active
        ? '<span class="cbt-student-status active">Aktif</span>'
        : '<span class="cbt-student-status inactive">Nonaktif</span>';
};

const siswaNormalize = (student) => ({
    id: student.id,
    nis: student.nis || '',
    full_name: student.full_name || student.name || '',
    gender: student.gender || '',
    class_id: student.class_id || '',
    class_name: student.class_name || student.classes?.name || '-',
    major: student.major || '',
    username: student.username || student.nis || '',
    is_active: student.is_active !== false,
    email: student.email || '',
    phone: student.phone || '',
    address: student.address || ''
});

const siswaFormField = (label, name, value = '', type = 'text', required = false) => `
    <div class="cbt-student-form-group">
        <label for="student-${name}">
            ${siswaEscape(label)}
            ${required ? '<span class="required">*</span>' : ''}
        </label>
        <input
            type="${siswaEscape(type)}"
            id="student-${name}"
            name="${siswaEscape(name)}"
            value="${siswaEscape(value)}"
            ${required ? 'required' : ''}
        >
    </div>
`;

const siswaRenderModal = (student = null, classes = []) => {
    const editing = Boolean(student);

    return `
        <div class="cbt-student-modal-backdrop" data-action="close-modal">
            <div class="cbt-student-modal" role="dialog" aria-modal="true"
                aria-labelledby="cbt-student-modal-title">

                <div class="cbt-student-modal-header">
                    <div>
                        <span class="cbt-student-modal-eyebrow">MANAJEMEN PESERTA</span>
                        <h2 id="cbt-student-modal-title">
                            ${editing ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
                        </h2>
                        <p>Lengkapi informasi peserta asesmen.</p>
                    </div>

                    <button type="button" class="cbt-student-modal-close"
                        data-action="close-modal" aria-label="Tutup">×</button>
                </div>

                <form id="cbt-student-form">
                    <div class="cbt-student-form-grid">
                        ${siswaFormField('NIS', 'nis', student?.nis || '', 'text', true)}
                        ${siswaFormField('Nama Lengkap', 'full_name', student?.full_name || '', 'text', true)}

                        <div class="cbt-student-form-group">
                            <label for="student-gender">Jenis Kelamin</label>
                            <select id="student-gender" name="gender">
                                <option value="">Pilih jenis kelamin</option>
                                <option value="L" ${student?.gender === 'L' ? 'selected' : ''}>Laki-laki</option>
                                <option value="P" ${student?.gender === 'P' ? 'selected' : ''}>Perempuan</option>
                            </select>
                        </div>

                        <div class="cbt-student-form-group">
                            <label for="student-class_id">Kelas <span class="required">*</span></label>
                            <select id="student-class_id" name="class_id" required>
                                <option value="">Pilih kelas</option>
                                ${classes.map(item => `
                                    <option value="${siswaEscape(item.id)}"
                                        ${student?.class_id === item.id ? 'selected' : ''}>
                                        ${siswaEscape(item.name)}
                                    </option>
                                `).join('')}
                            </select>
                        </div>

                        ${siswaFormField('Program Keahlian', 'major', student?.major || '')}
                        ${siswaFormField('Email', 'email', student?.email || '', 'email')}
                        ${siswaFormField('Nomor HP', 'phone', student?.phone || '', 'tel')}

                        <div class="cbt-student-form-group full">
                            <label for="student-address">Alamat</label>
                            <textarea id="student-address" name="address"
                                rows="3">${siswaEscape(student?.address || '')}</textarea>
                        </div>

                        ${!editing ? `
                            <div class="cbt-student-form-group">
                                <label for="student-password">Password Awal <span class="required">*</span></label>
                                <input type="password" id="student-password"
                                    name="password" minlength="8" required
                                    autocomplete="new-password">
                                <small>Minimal 8 karakter. Siswa dapat mengganti password setelah login.</small>
                            </div>
                        ` : ''}
                    </div>

                    <div class="cbt-student-form-note">
                        <strong>Perhatian:</strong>
                        Password harus diproses oleh backend yang aman.
                        Jangan menyimpan password dalam bentuk teks biasa di tabel siswa.
                    </div>

                    <div class="cbt-student-modal-actions">
                        <button type="button" class="cbt-student-btn secondary"
                            data-action="close-modal">Batal</button>
                        <button type="submit" class="cbt-student-btn primary">
                            ${editing ? 'Simpan Perubahan' : 'Simpan Siswa'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;
};

export function renderDataSiswa(target, options = {}) {
    if (!target) {
        console.error('Data Siswa: elemen target tidak ditemukan.');
        return;
    }

    if (dataSiswaCleanup) {
        dataSiswaCleanup();
        dataSiswaCleanup = null;
    }

    const {
        students = [],
        classes = [],
        loading = false,
        onAdd = () => {},
        onUpdate = () => {},
        onDelete = () => {},
        onToggleStatus = () => {},
        onImport = () => {},
        onRefresh = () => {},
        onBack = () => {}
    } = options;

    let studentData = students.map(siswaNormalize);
    let searchText = '';
    let classFilter = '';
    let statusFilter = '';
    let modalStudent = null;
    let modalOpen = false;

    target.innerHTML = `
        <section class="cbt-student-page">

            <div class="cbt-student-page-header">
                <div>
                    <button type="button" class="cbt-student-back"
                        data-action="back">‹ Kembali</button>

                    <span class="cbt-student-eyebrow">ADMINISTRASI SEKOLAH</span>
                    <h1>Data Siswa</h1>
                    <p>Kelola seluruh data peserta CBT ASTS SMK Muhammadiyah 3 Wates.</p>
                </div>

                <div class="cbt-student-header-actions">
                    <button type="button" class="cbt-student-btn secondary"
                        data-action="refresh">↻ Refresh</button>

                    <button type="button" class="cbt-student-btn secondary"
                        data-action="import">⇧ Impor Excel</button>

                    <button type="button" class="cbt-student-btn primary"
                        data-action="add">+ Tambah Siswa</button>
                </div>
            </div>

            <div class="cbt-student-summary">
                <div class="cbt-student-summary-card">
                    <span>Total Siswa</span>
                    <strong id="student-total">0</strong>
                    <small>Data peserta terdaftar</small>
                </div>

                <div class="cbt-student-summary-card">
                    <span>Akun Aktif</span>
                    <strong id="student-active">0</strong>
                    <small>Dapat menggunakan sistem</small>
                </div>

                <div class="cbt-student-summary-card">
                    <span>Akun Nonaktif</span>
                    <strong id="student-inactive">0</strong>
                    <small>Akses login dinonaktifkan</small>
                </div>

                <div class="cbt-student-summary-card">
                    <span>Jumlah Kelas</span>
                    <strong id="student-classes">0</strong>
                    <small>Kelas yang memiliki siswa</small>
                </div>
            </div>

            <div class="cbt-student-table-panel">
                <div class="cbt-student-table-heading">
                    <div>
                        <h2>Daftar Peserta Didik</h2>
                        <p>Gunakan pencarian atau filter untuk menemukan siswa.</p>
                    </div>
                </div>

                <div class="cbt-student-filters">
                    <div class="cbt-student-search">
                        <span>⌕</span>
                        <input type="search" id="student-search"
                            placeholder="Cari nama siswa atau NIS...">
                    </div>

                    <select id="student-class-filter">
                        <option value="">Semua Kelas</option>
                        ${classes.map(item => `
                            <option value="${siswaEscape(item.id)}">
                                ${siswaEscape(item.name)}
                            </option>
                        `).join('')}
                    </select>

                    <select id="student-status-filter">
                        <option value="">Semua Status</option>
                        <option value="active">Aktif</option>
                        <option value="inactive">Nonaktif</option>
                    </select>
                </div>

                <div class="cbt-student-table-wrap">
                    <table class="cbt-student-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Nama Siswa</th>
                                <th>NIS</th>
                                <th>Kelas</th>
                                <th>Jenis Kelamin</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody id="student-table-body"></tbody>
                    </table>
                </div>

                <div class="cbt-student-mobile-list" id="student-mobile-list"></div>

                <div class="cbt-student-table-footer">
                    <span id="student-showing">Menampilkan 0 siswa</span>
                    <button type="button" data-action="refresh"
                        class="cbt-student-text-button">Muat ulang data</button>
                </div>
            </div>

            <div class="cbt-student-security-note">
                <span>🔒</span>
                <div>
                    <strong>Keamanan Data Peserta</strong>
                    <p>
                        Pengelolaan akun dan data siswa harus divalidasi
                        oleh backend. Hak akses administrator tetap diperiksa
                        di Supabase, bukan hanya melalui tampilan halaman.
                    </p>
                </div>
            </div>

            <div id="student-modal-container"></div>
        </section>
    `;

    const body = target.querySelector('#student-table-body');
    const mobileList = target.querySelector('#student-mobile-list');
    const modalContainer = target.querySelector('#student-modal-container');

    const getFilteredStudents = () => {
        return studentData.filter(student => {
            const keyword = searchText.toLowerCase();

            const matchesSearch =
                !keyword ||
                student.full_name.toLowerCase().includes(keyword) ||
                student.nis.toLowerCase().includes(keyword);

            const matchesClass =
                !classFilter || student.class_id === classFilter;

            const matchesStatus =
                !statusFilter ||
                (statusFilter === 'active' && student.is_active) ||
                (statusFilter === 'inactive' && !student.is_active);

            return matchesSearch && matchesClass && matchesStatus;
        });
    };

    const renderTable = () => {
        const filtered = getFilteredStudents();

        const activeCount = studentData.filter(s => s.is_active).length;
        const inactiveCount = studentData.length - activeCount;
        const classCount = new Set(
            studentData.map(s => s.class_id).filter(Boolean)
        ).size;

        target.querySelector('#student-total').textContent =
            siswaFormatNumber(studentData.length);

        target.querySelector('#student-active').textContent =
            siswaFormatNumber(activeCount);

        target.querySelector('#student-inactive').textContent =
            siswaFormatNumber(inactiveCount);

        target.querySelector('#student-classes').textContent =
            siswaFormatNumber(classCount);

        target.querySelector('#student-showing').textContent =
            `Menampilkan ${filtered.length} dari ${studentData.length} siswa`;

        if (loading) {
            body.innerHTML = `
                <tr><td colspan="7" class="cbt-student-empty">
                    Memuat data siswa...
                </td></tr>
            `;
            mobileList.innerHTML = '';
            return;
        }

        if (!filtered.length) {
            body.innerHTML = `
                <tr><td colspan="7" class="cbt-student-empty">
                    Tidak ada data siswa yang ditemukan.
                </td></tr>
            `;
            mobileList.innerHTML = `
                <div class="cbt-student-empty-mobile">
                    Tidak ada data siswa yang ditemukan.
                </div>
            `;
            return;
        }

        body.innerHTML = filtered.map((student, index) => `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <div class="cbt-student-name-cell">
                        <span class="cbt-student-avatar">
                            ${siswaEscape(siswaInitials(student.full_name))}
                        </span>
                        <strong>${siswaEscape(student.full_name)}</strong>
                    </div>
                </td>
                <td>${siswaEscape(student.nis)}</td>
                <td>${siswaEscape(student.class_name)}</td>
                <td>${student.gender === 'L' ? 'Laki-laki' : student.gender === 'P' ? 'Perempuan' : '-'}</td>
                <td>${siswaStatus(student.is_active)}</td>
                <td>
                    <div class="cbt-student-row-actions">
                        <button type="button" data-action="edit"
                            data-id="${siswaEscape(student.id)}"
                            title="Edit">✎</button>

                        <button type="button" data-action="toggle"
                            data-id="${siswaEscape(student.id)}"
                            title="${student.is_active ? 'Nonaktifkan' : 'Aktifkan'}">
                            ${student.is_active ? '⊘' : '✓'}
                        </button>

                        <button type="button" data-action="delete"
                            data-id="${siswaEscape(student.id)}"
                            title="Hapus">⌫</button>
                    </div>
                </td>
            </tr>
        `).join('');

        mobileList.innerHTML = filtered.map(student => `
            <article class="cbt-student-mobile-card">
                <div class="cbt-student-mobile-top">
                    <span class="cbt-student-avatar">
                        ${siswaEscape(siswaInitials(student.full_name))}
                    </span>
                    <div>
                        <strong>${siswaEscape(student.full_name)}</strong>
                        <small>NIS: ${siswaEscape(student.nis)}</small>
                    </div>
                    ${siswaStatus(student.is_active)}
                </div>

                <div class="cbt-student-mobile-meta">
                    <span>Kelas: ${siswaEscape(student.class_name)}</span>
                    <span>${student.gender === 'L' ? 'Laki-laki' : student.gender === 'P' ? 'Perempuan' : '-'}</span>
                </div>

                <div class="cbt-student-mobile-actions">
                    <button type="button" data-action="edit"
                        data-id="${siswaEscape(student.id)}">Edit</button>

                    <button type="button" data-action="toggle"
                        data-id="${siswaEscape(student.id)}">
                        ${student.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>

                    <button type="button" data-action="delete"
                        data-id="${siswaEscape(student.id)}">Hapus</button>
                </div>
            </article>
        `).join('');
    };

    const openModal = (student = null) => {
        modalStudent = student;
        modalOpen = true;
        modalContainer.innerHTML = siswaRenderModal(student, classes);

        const form = modalContainer.querySelector('#cbt-student-form');

        form.addEventListener('submit', async (event) => {
            event.preventDefault();

            const formData = new FormData(form);
            const data = Object.fromEntries(formData.entries());

            data.nis = String(data.nis || '').trim();
            data.full_name = String(data.full_name || '').trim();

            if (!data.nis || !data.full_name || !data.class_id) {
                alert('NIS, nama lengkap, dan kelas wajib diisi.');
                return;
            }

            if (!student && String(data.password || '').length < 8) {
                alert('Password awal minimal 8 karakter.');
                return;
            }

            const submitButton = form.querySelector('[type="submit"]');
            submitButton.disabled = true;
            submitButton.textContent = 'Menyimpan...';

            try {
                if (student) {
                    delete data.password;
                    await onUpdate(student.id, data);
                } else {
                    await onAdd(data);
                }

                modalContainer.innerHTML = '';
                modalOpen = false;
            } catch (error) {
                alert(error?.message || 'Gagal menyimpan data siswa.');
                submitButton.disabled = false;
                submitButton.textContent = student
                    ? 'Simpan Perubahan'
                    : 'Simpan Siswa';
            }
        });
    };

    const closeModal = () => {
        modalContainer.innerHTML = '';
        modalOpen = false;
        modalStudent = null;
    };

    const handleClick = async (event) => {
        const button = event.target.closest('[data-action]');
        if (!button || !target.contains(button)) return;

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (action === 'back') {
            onBack();
        }

        if (action === 'refresh') {
            await onRefresh();
        }

        if (action === 'import') {
            onImport();
        }

        if (action === 'add') {
            openModal();
        }

        if (action === 'close-modal') {
            if (event.target === button || button.classList.contains('cbt-student-modal-close')) {
                closeModal();
            }
        }

        if (action === 'edit') {
            const student = studentData.find(item => String(item.id) === String(id));
            if (student) openModal(student);
        }

        if (action === 'delete') {
            const student = studentData.find(item => String(item.id) === String(id));
            if (!student) return;

            const confirmed = window.confirm(
                `Akun ${student.full_name} akan dinonaktifkan agar riwayat ujian tetap tersimpan. Lanjutkan?`
            );

            if (!confirmed) return;

            try {
                await onDelete(student.id);
            } catch (error) {
                alert(error?.message || 'Gagal menghapus data siswa.');
            }
        }

        if (action === 'toggle') {
            const student = studentData.find(item => String(item.id) === String(id));
            if (!student) return;

            const nextStatus = !student.is_active;
            const confirmed = window.confirm(
                `Yakin ingin ${nextStatus ? 'mengaktifkan' : 'menonaktifkan'} akun ${student.full_name}?`
            );

            if (!confirmed) return;

            try {
                await onToggleStatus(student.id, nextStatus);
            } catch (error) {
                alert(error?.message || 'Gagal mengubah status akun.');
            }
        }
    };

    const handleInput = (event) => {
        if (event.target.id === 'student-search') {
            searchText = event.target.value.trim();
            renderTable();
        }

        if (event.target.id === 'student-class-filter') {
            classFilter = event.target.value;
            renderTable();
        }

        if (event.target.id === 'student-status-filter') {
            statusFilter = event.target.value;
            renderTable();
        }
    };

    target.addEventListener('click', handleClick);
    target.addEventListener('input', handleInput);
    target.addEventListener('change', handleInput);

    const cleanup = () => {
        target.removeEventListener('click', handleClick);
        target.removeEventListener('input', handleInput);
        target.removeEventListener('change', handleInput);
    };

    dataSiswaCleanup = cleanup;

    renderTable();

    return {
        refreshData(newStudents) {
            studentData = newStudents.map(siswaNormalize);
            renderTable();
        },
        destroy: destroyDataSiswa
    };
}

function siswaFormatNumber(value) {
    return new Intl.NumberFormat('id-ID').format(Number(value) || 0);
}

export function destroyDataSiswa() {
    if (dataSiswaCleanup) {
        dataSiswaCleanup();
        dataSiswaCleanup = null;
    }
}
