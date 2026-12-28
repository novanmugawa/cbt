
/**
 * DATA KELAS - CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Pengelolaan:
 * - Daftar kelas
 * - Tambah kelas
 * - Edit kelas
 * - Hapus kelas
 * - Pencarian kelas
 * - Filter tingkat
 * - Jumlah siswa per kelas
 *
 * Database diakses melalui callback dari pemanggil.
 */

let dataKelasCleanup = null;

const kelasEscape = (value) => {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
};

const kelasNumber = value =>
    new Intl.NumberFormat('id-ID').format(Number(value) || 0);

const kelasNormalize = item => ({
    id: item.id,
    name: item.name || '',
    grade: String(item.grade || ''),
    major: item.major || '',
    academic_year: item.academic_year || '2026/2027',
    capacity: Number(item.capacity) || 36,
    student_count: Number(item.student_count ?? item.students?.length ?? 0),
    homeroom_teacher: item.homeroom_teacher || '',
    is_active: item.is_active !== false
});

const kelasRenderModal = (item = null) => {
    const editing = Boolean(item);

    return `
        <div class="cbt-class-modal-backdrop" data-action="close-modal">
            <div class="cbt-class-modal" role="dialog"
                aria-modal="true" aria-labelledby="class-modal-title">

                <div class="cbt-class-modal-header">
                    <div>
                        <span class="cbt-class-eyebrow">MANAJEMEN ROMBONGAN BELAJAR</span>
                        <h2 id="class-modal-title">
                            ${editing ? 'Edit Data Kelas' : 'Tambah Kelas Baru'}
                        </h2>
                        <p>Masukkan informasi kelas dengan benar.</p>
                    </div>

                    <button type="button" class="cbt-class-close"
                        data-action="close-modal" aria-label="Tutup">×</button>
                </div>

                <form id="cbt-class-form">

                    <div class="cbt-class-form-grid">

                        <div class="cbt-class-form-group">
                            <label for="class-name">Nama Kelas <span>*</span></label>
                            <input
                                id="class-name"
                                name="name"
                                type="text"
                                placeholder="Contoh: X TJKT 1"
                                value="${kelasEscape(item?.name || '')}"
                                required
                                maxlength="50"
                            >
                        </div>

                        <div class="cbt-class-form-group">
                            <label for="class-grade">Tingkat <span>*</span></label>
                            <select id="class-grade" name="grade" required>
                                <option value="">Pilih tingkat</option>
                                <option value="10" ${item?.grade === '10' ? 'selected' : ''}>Kelas X</option>
                                <option value="11" ${item?.grade === '11' ? 'selected' : ''}>Kelas XI</option>
                                <option value="12" ${item?.grade === '12' ? 'selected' : ''}>Kelas XII</option>
                            </select>
                        </div>

                        <div class="cbt-class-form-group">
                            <label for="class-major">Program Keahlian</label>
                            <input
                                id="class-major"
                                name="major"
                                type="text"
                                placeholder="Contoh: TJKT"
                                value="${kelasEscape(item?.major || '')}"
                            >
                        </div>

                        <div class="cbt-class-form-group">
                            <label for="class-capacity">Kapasitas Siswa</label>
                            <input
                                id="class-capacity"
                                name="capacity"
                                type="number"
                                min="1"
                                max="100"
                                value="${item?.capacity || 36}"
                            >
                        </div>

                        <div class="cbt-class-form-group full">
                            <label for="class-homeroom">Wali Kelas</label>
                            <input
                                id="class-homeroom"
                                name="homeroom_teacher"
                                type="text"
                                placeholder="Nama wali kelas"
                                value="${kelasEscape(item?.homeroom_teacher || '')}"
                            >
                        </div>

                        <div class="cbt-class-form-group full">
                            <label for="class-academic-year">Tahun Pelajaran</label>
                            <input
                                id="class-academic-year"
                                name="academic_year"
                                type="text"
                                value="${kelasEscape(item?.academic_year || '2026/2027')}"
                                required
                            >
                        </div>

                        <div class="cbt-class-form-group full">
                            <label class="cbt-class-checkbox">
                                <input
                                    type="checkbox"
                                    name="is_active"
                                    ${item?.is_active === false ? '' : 'checked'}
                                >
                                <span>Kelas aktif dan dapat digunakan</span>
                            </label>
                        </div>

                    </div>

                    <div class="cbt-class-form-note">
                        <strong>Informasi:</strong>
                        Pastikan nama kelas tidak sama dengan kelas lain
                        pada tahun pelajaran yang sama.
                    </div>

                    <div class="cbt-class-modal-actions">
                        <button type="button" class="cbt-class-btn secondary"
                            data-action="close-modal">Batal</button>

                        <button type="submit" class="cbt-class-btn primary">
                            ${editing ? 'Simpan Perubahan' : 'Simpan Kelas'}
                        </button>
                    </div>

                </form>
            </div>
        </div>
    `;
};

export function renderDataKelas(target, options = {}) {
    if (!target) {
        console.error('Data Kelas: elemen target tidak ditemukan.');
        return;
    }

    if (dataKelasCleanup) {
        dataKelasCleanup();
        dataKelasCleanup = null;
    }

    const {
        classes = [],
        loading = false,
        onAdd = () => {},
        onUpdate = () => {},
        onDelete = () => {},
        onRefresh = () => {},
        onBack = () => {}
    } = options;

    let classData = classes.map(kelasNormalize);
    let searchText = '';
    let gradeFilter = '';
    let statusFilter = '';

    target.innerHTML = `
        <section class="cbt-class-page">

            <header class="cbt-class-page-header">
                <div>
                    <button type="button" class="cbt-class-back cbt-unified-back"
                        data-action="back"><span aria-hidden="true">←</span> Kembali</button>

                    <span class="cbt-class-eyebrow">ADMINISTRASI SEKOLAH</span>
                    <h1>Data Kelas</h1>
                    <p>Kelola rombongan belajar dan program keahlian.</p>
                </div>

                <div class="cbt-class-header-actions">
                    <button type="button" class="cbt-class-btn secondary"
                        data-action="refresh">↻ Refresh</button>

                    <button type="button" class="cbt-class-btn primary"
                        data-action="add">+ Tambah Kelas</button>
                </div>
            </header>

            <div class="cbt-class-summary">

                <div class="cbt-class-summary-card">
                    <span>Total Kelas</span>
                    <strong id="class-total">0</strong>
                    <small>Seluruh rombongan belajar</small>
                </div>

                <div class="cbt-class-summary-card">
                    <span>Kelas Aktif</span>
                    <strong id="class-active">0</strong>
                    <small>Kelas yang dapat digunakan</small>
                </div>

                <div class="cbt-class-summary-card">
                    <span>Total Siswa</span>
                    <strong id="class-students">0</strong>
                    <small>Jumlah siswa pada seluruh kelas</small>
                </div>

                <div class="cbt-class-summary-card">
                    <span>Program Keahlian</span>
                    <strong id="class-majors">0</strong>
                    <small>Program keahlian terdaftar</small>
                </div>

            </div>

            <div class="cbt-class-panel">

                <div class="cbt-class-panel-heading">
                    <div>
                        <h2>Daftar Rombongan Belajar</h2>
                        <p>Data kelas berdasarkan tahun pelajaran.</p>
                    </div>
                </div>

                <div class="cbt-class-filters">

                    <div class="cbt-class-search">
                        <span>⌕</span>
                        <input type="search" id="class-search"
                            placeholder="Cari nama kelas atau program keahlian...">
                    </div>

                    <select id="class-grade-filter">
                        <option value="">Semua Tingkat</option>
                        <option value="10">Kelas X</option>
                        <option value="11">Kelas XI</option>
                        <option value="12">Kelas XII</option>
                    </select>

                    <select id="class-status-filter">
                        <option value="">Semua Status</option>
                        <option value="active">Aktif</option>
                        <option value="inactive">Nonaktif</option>
                    </select>

                </div>

                <div class="cbt-class-table-wrap">
                    <table class="cbt-class-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Nama Kelas</th>
                                <th>Tingkat</th>
                                <th>Program Keahlian</th>
                                <th>Wali Kelas</th>
                                <th>Jumlah Siswa</th>
                                <th>Kapasitas</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>

                        <tbody id="class-table-body"></tbody>
                    </table>
                </div>

                <div class="cbt-class-mobile-list"
                    id="class-mobile-list"></div>

                <div class="cbt-class-table-footer">
                    <span id="class-showing">Menampilkan 0 kelas</span>
                    <span>Tahun Pelajaran 2026/2027</span>
                </div>

            </div>

            <div class="cbt-class-information">
                <span>ⓘ</span>
                <div>
                    <strong>Pengelolaan Data Kelas</strong>
                    <p>
                        Data kelas digunakan untuk mengelompokkan peserta,
                        mengatur penugasan ujian, dan membuat laporan hasil
                        asesmen berdasarkan rombongan belajar.
                    </p>
                </div>
            </div>

            <div id="class-modal-container"></div>

        </section>
    `;

    const body = target.querySelector('#class-table-body');
    const mobileList = target.querySelector('#class-mobile-list');
    const modalContainer = target.querySelector('#class-modal-container');

    const getFilteredClasses = () => {
        return classData.filter(item => {
            const keyword = searchText.toLowerCase();

            const matchesSearch =
                !keyword ||
                item.name.toLowerCase().includes(keyword) ||
                item.major.toLowerCase().includes(keyword) ||
                item.homeroom_teacher.toLowerCase().includes(keyword);

            const matchesGrade =
                !gradeFilter || item.grade === gradeFilter;

            const matchesStatus =
                !statusFilter ||
                (statusFilter === 'active' && item.is_active) ||
                (statusFilter === 'inactive' && !item.is_active);

            return matchesSearch && matchesGrade && matchesStatus;
        });
    };

    const renderTable = () => {
        const filtered = getFilteredClasses();

        const active = classData.filter(item => item.is_active).length;
        const totalStudents = classData.reduce(
            (sum, item) => sum + item.student_count, 0
        );
        const majors = new Set(
            classData.map(item => item.major.trim()).filter(Boolean)
        ).size;

        target.querySelector('#class-total').textContent =
            kelasNumber(classData.length);

        target.querySelector('#class-active').textContent =
            kelasNumber(active);

        target.querySelector('#class-students').textContent =
            kelasNumber(totalStudents);

        target.querySelector('#class-majors').textContent =
            kelasNumber(majors);

        target.querySelector('#class-showing').textContent =
            `Menampilkan ${filtered.length} dari ${classData.length} kelas`;

        if (loading) {
            body.innerHTML = `
                <tr><td colspan="9" class="cbt-class-empty">
                    Memuat data kelas...
                </td></tr>
            `;
            mobileList.innerHTML = '';
            return;
        }

        if (!filtered.length) {
            body.innerHTML = `
                <tr><td colspan="9" class="cbt-class-empty">
                    Tidak ada data kelas yang ditemukan.
                </td></tr>
            `;

            mobileList.innerHTML = `
                <div class="cbt-class-empty">
                    Tidak ada data kelas yang ditemukan.
                </div>
            `;
            return;
        }

        body.innerHTML = filtered.map((item, index) => `
            <tr>
                <td>${index + 1}</td>

                <td>
                    <strong class="cbt-class-name">
                        ${kelasEscape(item.name)}
                    </strong>
                </td>

                <td>Kelas ${kelasEscape(
                    item.grade === '10' ? 'X' :
                    item.grade === '11' ? 'XI' :
                    item.grade === '12' ? 'XII' : item.grade
                )}</td>

                <td>${kelasEscape(item.major || '-')}</td>
                <td>${kelasEscape(item.homeroom_teacher || '-')}</td>
                <td>${kelasNumber(item.student_count)}</td>
                <td>${kelasNumber(item.capacity)}</td>

                <td>
                    <span class="cbt-class-status ${item.is_active ? 'active' : 'inactive'}">
                        ${item.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                </td>

                <td>
                    <div class="cbt-class-actions">
                        <button type="button" data-action="edit"
                            data-id="${kelasEscape(item.id)}"
                            title="Edit">✎</button>

                        <button type="button" data-action="delete"
                            data-id="${kelasEscape(item.id)}"
                            title="Hapus">⌫</button>
                    </div>
                </td>
            </tr>
        `).join('');

        mobileList.innerHTML = filtered.map(item => `
            <article class="cbt-class-mobile-card">

                <div class="cbt-class-mobile-heading">
                    <div>
                        <strong>${kelasEscape(item.name)}</strong>
                        <small>
                            Kelas ${kelasEscape(
                                item.grade === '10' ? 'X' :
                                item.grade === '11' ? 'XI' :
                                item.grade === '12' ? 'XII' : item.grade
                            )}
                            · ${kelasEscape(item.major || 'Tanpa program')}
                        </small>
                    </div>

                    <span class="cbt-class-status ${item.is_active ? 'active' : 'inactive'}">
                        ${item.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                </div>

                <div class="cbt-class-mobile-info">
                    <span>Wali: ${kelasEscape(item.homeroom_teacher || '-')}</span>
                    <span>
                        Siswa: ${kelasNumber(item.student_count)}
                        / ${kelasNumber(item.capacity)}
                    </span>
                </div>

                <div class="cbt-class-mobile-actions">
                    <button type="button" data-action="edit"
                        data-id="${kelasEscape(item.id)}">Edit</button>

                    <button type="button" data-action="delete"
                        data-id="${kelasEscape(item.id)}">Hapus</button>
                </div>

            </article>
        `).join('');
    };

    const openModal = (item = null) => {
        modalContainer.innerHTML = kelasRenderModal(item);

        const form = modalContainer.querySelector('#cbt-class-form');

        form.addEventListener('submit', async event => {
            event.preventDefault();

            const formData = new FormData(form);
            const data = Object.fromEntries(formData.entries());

            data.name = String(data.name || '').trim();
            data.grade = String(data.grade || '');
            data.major = String(data.major || '').trim();
            data.homeroom_teacher = String(
                data.homeroom_teacher || ''
            ).trim();
            data.academic_year = String(
                data.academic_year || ''
            ).trim();
            data.capacity = Number(data.capacity) || 36;
            data.is_active = form.elements.is_active.checked;

            if (!data.name || !data.grade || !data.academic_year) {
                alert('Nama kelas, tingkat, dan tahun pelajaran wajib diisi.');
                return;
            }

            if (data.capacity < 1 || data.capacity > 100) {
                alert('Kapasitas kelas harus antara 1 sampai 100 siswa.');
                return;
            }

            const duplicate = classData.some(existing =>
                existing.name.toLowerCase() === data.name.toLowerCase() &&
                existing.academic_year === data.academic_year &&
                String(existing.id) !== String(item?.id || '')
            );

            if (duplicate) {
                alert('Nama kelas tersebut sudah terdaftar pada tahun pelajaran yang sama.');
                return;
            }

            const submit = form.querySelector('[type="submit"]');
            submit.disabled = true;
            submit.textContent = 'Menyimpan...';

            try {
                if (item) {
                    await onUpdate(item.id, data);
                } else {
                    await onAdd(data);
                }

                modalContainer.innerHTML = '';
            } catch (error) {
                alert(error?.message || 'Gagal menyimpan data kelas.');
                submit.disabled = false;
                submit.textContent = item
                    ? 'Simpan Perubahan'
                    : 'Simpan Kelas';
            }
        });
    };

    const closeModal = () => {
        modalContainer.innerHTML = '';
    };

    const handleClick = async event => {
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

        if (action === 'add') {
            openModal();
        }

        if (action === 'close-modal') {
            if (
                event.target === button ||
                button.classList.contains('cbt-class-close')
            ) {
                closeModal();
            }
        }

        if (action === 'edit') {
            const item = classData.find(
                row => String(row.id) === String(id)
            );

            if (item) openModal(item);
        }

        if (action === 'delete') {
            const item = classData.find(
                row => String(row.id) === String(id)
            );

            if (!item) return;

            if (item.student_count > 0) {
                alert(
                    `Kelas ${item.name} masih memiliki ${item.student_count} siswa. Pindahkan siswa terlebih dahulu sebelum menghapus kelas.`
                );
                return;
            }

            const confirmed = window.confirm(
                `Apakah Anda yakin ingin menghapus kelas "${item.name}"?`
            );

            if (!confirmed) return;

            try {
                await onDelete(item.id);
            } catch (error) {
                alert(error?.message || 'Gagal menghapus kelas.');
            }
        }
    };

    const handleInput = event => {
        if (event.target.id === 'class-search') {
            searchText = event.target.value.trim();
            renderTable();
        }

        if (event.target.id === 'class-grade-filter') {
            gradeFilter = event.target.value;
            renderTable();
        }

        if (event.target.id === 'class-status-filter') {
            statusFilter = event.target.value;
            renderTable();
        }
    };

    target.addEventListener('click', handleClick);
    target.addEventListener('input', handleInput);
    target.addEventListener('change', handleInput);

    dataKelasCleanup = () => {
        target.removeEventListener('click', handleClick);
        target.removeEventListener('input', handleInput);
        target.removeEventListener('change', handleInput);
    };

    renderTable();

    return {
        refreshData(newClasses) {
            classData = newClasses.map(kelasNormalize);
            renderTable();
        },
        destroy: destroyDataKelas
    };
}

export function destroyDataKelas() {
    if (dataKelasCleanup) {
        dataKelasCleanup();
        dataKelasCleanup = null;
    }
}
