
/**
 * CBT ASTS - Manajemen Data Guru
 * Lokasi: src/pages/admin/DataGuru.js
 *
 * Data guru dikelola melalui callback agar nantinya dapat
 * dihubungkan ke Supabase melalui teacherService.
 */

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[char]));

const normalizeTeacher = (teacher = {}) => ({
    id: teacher.id ?? '',
    full_name: teacher.full_name ?? teacher.name ?? '',
    nip: teacher.nip ?? '',
    email: teacher.email ?? '',
    phone: teacher.phone ?? '',
    subjects: Array.isArray(teacher.subjects) ? teacher.subjects : [],
    role: teacher.role ?? 'teacher',
    is_active: teacher.is_active !== false
});

export function renderDataGuru(target, {
    teachers = [],
    subjects = [],
    loading = false,
    onAdd = async () => {},
    onUpdate = async () => {},
    onPermanentDelete = async () => {},
    onToggleStatus = async () => {},
    onRefresh = async () => {},
    onBack = () => {}
} = {}) {
    if (!target) return;

    const state = {
        teachers: teachers.map(normalizeTeacher),
        subjects,
        search: '',
        subjectFilter: '',
        statusFilter: 'all',
        loading,
        modalOpen: false,
        editingId: null
    };

    const subjectName = (subject) =>
        typeof subject === 'string' ? subject : (subject.name ?? subject.subject_name ?? '');

    const getFilteredTeachers = () => state.teachers.filter(teacher => {
        const keyword = state.search.toLowerCase();
        const matchesSearch = [
            teacher.full_name,
            teacher.nip,
            teacher.email,
            teacher.phone
        ].join(' ').toLowerCase().includes(keyword);

        const matchesSubject = !state.subjectFilter ||
            teacher.subjects.some(item => (typeof item === 'string' ? item : item.name) === state.subjectFilter);

        const matchesStatus = state.statusFilter === 'all' ||
            (state.statusFilter === 'active' && teacher.is_active) ||
            (state.statusFilter === 'inactive' && !teacher.is_active);

        return matchesSearch && matchesSubject && matchesStatus;
    });

    const renderRows = () => {
        const rows = getFilteredTeachers();

        if (!rows.length) {
            return `
                <tr>
                    <td colspan="6" class="cbt-teacher-empty">
                        <span class="cbt-teacher-empty-icon">👨‍🏫</span>
                        <strong>Data guru tidak ditemukan</strong>
                        <small>Coba ubah kata kunci atau filter pencarian.</small>
                    </td>
                </tr>`;
        }

        return rows.map((teacher, index) => `
            <tr>
                <td class="cbt-teacher-number">${index + 1}</td>
                <td>
                    <div class="cbt-teacher-person">
                        <div class="cbt-teacher-avatar">
                            ${escapeHTML(teacher.full_name.charAt(0).toUpperCase() || 'G')}
                        </div>
                        <div>
                            <strong>${escapeHTML(teacher.full_name)}</strong>
                            <small>${escapeHTML(teacher.email || 'Email belum diisi')}</small>
                        </div>
                    </div>
                </td>
                <td>${escapeHTML(teacher.nip || '-')}</td>
                <td>
                    <div class="cbt-teacher-subject-list">
                        ${teacher.subjects.length
                            ? teacher.subjects.map(item => `<span>${escapeHTML(typeof item === 'string' ? item : item.name)}</span>`).join('')
                            : '<small class="cbt-teacher-muted">Belum ditentukan</small>'}
                    </div>
                </td>
                <td>
                    <span class="cbt-teacher-status ${teacher.is_active ? 'is-active' : 'is-inactive'}">
                        ${teacher.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                </td>
                <td>
                    <div class="cbt-teacher-actions">
                        <button type="button" data-action="edit" data-id="${escapeHTML(teacher.id)}" title="Edit">✏️</button>
                        <button type="button" class="cbt-teacher-action-status" data-action="toggle" data-id="${escapeHTML(teacher.id)}" title="${teacher.is_active ? 'Nonaktifkan' : 'Aktifkan'}">
                            ${teacher.is_active ? '⏸️ Nonaktifkan' : '▶️ Aktifkan'}
                        </button>
                        <button type="button" class="danger cbt-teacher-action-delete" data-action="delete" data-id="${escapeHTML(teacher.id)}" title="Hapus Permanen">🗑️ Hapus Permanen</button>
                    </div>
                </td>
            </tr>
        `).join('');
    };

    const renderSubjectOptions = (selected = []) => {
        const selectedIds = selected.map(item => typeof item === 'string' ? item : item.id);
        return state.subjects.map(subject => {
            const name = subjectName(subject);
            return `
                <label class="cbt-teacher-check-option">
                    <input type="checkbox" name="subjects" value="${escapeHTML(subject.id)}"
                        ${selectedIds.includes(subject.id) ? 'checked' : ''}>
                    <span>${escapeHTML(name)}</span>
                </label>`;
        }).join('');
    };

    const renderModal = (teacher = null) => {
        const current = teacher || {
            full_name: '',
            nip: '',
            email: '',
            subjects: [],
            is_active: true
        };

        state.modalOpen = true;
        state.editingId = teacher?.id ?? null;

        const subjectContent = state.subjects.length
            ? renderSubjectOptions(current.subjects)
            : '<small class="cbt-teacher-muted">Data mata pelajaran belum tersedia. Guru tetap dapat disimpan.</small>';

        const modal = document.createElement('div');
        modal.className = 'cbt-teacher-modal-overlay';
        modal.id = 'cbt-teacher-modal';
        modal.innerHTML = `
            <div class="cbt-teacher-modal" role="dialog" aria-modal="true" aria-labelledby="cbt-teacher-modal-title">
                <div class="cbt-teacher-modal-header">
                    <div>
                        <h3 id="cbt-teacher-modal-title">${teacher ? 'Edit Data Guru' : 'Tambah Guru Baru'}</h3>
                        <p>Lengkapi informasi guru di bawah ini.</p>
                    </div>
                    <button type="button" data-action="close-modal" class="cbt-teacher-close">✕</button>
                </div>
                <form id="cbt-teacher-form">
                    <div class="cbt-teacher-form-grid">
                        <label class="cbt-teacher-field cbt-teacher-field-full">
                            <span>Nama lengkap <b>*</b></span>
                            <input name="full_name" required maxlength="150"
                                value="${escapeHTML(current.full_name)}" placeholder="Nama lengkap guru">
                        </label>
                        <label class="cbt-teacher-field">
                            <span>NIP / NBM</span>
                            <input name="nip" maxlength="50" value="${escapeHTML(current.nip)}"
                                placeholder="Nomor identitas guru">
                        </label>
                        <label class="cbt-teacher-field cbt-teacher-field-full">
                            <span>Email akun guru <b>*</b></span>
                            <input name="email" type="email" required maxlength="150"
                                value="${escapeHTML(current.email)}" placeholder="nama@sekolah.sch.id">
                            <small>Email digunakan untuk login petugas. Pembuatan akun dilakukan melalui proses backend yang aman.</small>
                        </label>
                        ${!teacher ? `
                        <label class="cbt-teacher-field cbt-teacher-field-full">
                            <span>Password awal akun <b>*</b></span>
                            <input name="password" type="password" required minlength="8" maxlength="72"
                                autocomplete="new-password" placeholder="Minimal 8 karakter">
                            <small>Berikan password awal kepada guru melalui saluran yang aman.</small>
                        </label>` : ''}
                        <div class="cbt-teacher-field cbt-teacher-field-full">
                            <span>Mata pelajaran yang diampu</span>
                            <div class="cbt-teacher-subject-options">
                                ${subjectContent}
                            </div>
                        </div>
                        <label class="cbt-teacher-field cbt-teacher-field-full">
                            <span>Status guru</span>
                            <select name="is_active">
                                <option value="true" ${current.is_active ? 'selected' : ''}>Aktif</option>
                                <option value="false" ${!current.is_active ? 'selected' : ''}>Nonaktif</option>
                            </select>
                        </label>
                    </div>
                    <div class="cbt-teacher-modal-footer">
                        <button type="button" class="cbt-teacher-btn cbt-teacher-btn-light" data-action="close-modal">Batal</button>
                        <button type="submit" class="cbt-teacher-btn cbt-teacher-btn-primary">
                            ${teacher ? 'Simpan Perubahan' : 'Simpan Guru'}
                        </button>
                    </div>
                </form>
            </div>`;

        target.appendChild(modal);
        modal.querySelector('[name="full_name"]')?.focus();
    };

    const closeModal = () => {
        target.querySelector('#cbt-teacher-modal')?.remove();
        state.modalOpen = false;
        state.editingId = null;
    };

    const render = () => {
        const activeCount = state.teachers.filter(item => item.is_active).length;
        const inactiveCount = state.teachers.length - activeCount;

        target.innerHTML = `
            <section class="cbt-teacher-page">
                <div class="cbt-teacher-heading">
                    <div>
                        <button type="button" class="cbt-teacher-back cbt-unified-back" data-action="back"><span aria-hidden="true">←</span> Kembali</button>
                        <h2>Manajemen Data Guru</h2>
                        <p>Kelola identitas, akun, dan mata pelajaran guru SMK Muhammadiyah 3 Wates.</p>
                    </div>
                    <button type="button" class="cbt-teacher-btn cbt-teacher-btn-primary" data-action="add">
                        + Tambah Guru
                    </button>
                </div>

                <div class="cbt-teacher-stat-grid">
                    <div class="cbt-teacher-stat-card">
                        <span class="cbt-teacher-stat-icon">👨‍🏫</span>
                        <div><small>Total Guru</small><strong>${state.teachers.length}</strong></div>
                    </div>
                    <div class="cbt-teacher-stat-card">
                        <span class="cbt-teacher-stat-icon">✅</span>
                        <div><small>Guru Aktif</small><strong>${activeCount}</strong></div>
                    </div>
                    <div class="cbt-teacher-stat-card">
                        <span class="cbt-teacher-stat-icon">⏸️</span>
                        <div><small>Guru Nonaktif</small><strong>${inactiveCount}</strong></div>
                    </div>
                </div>

                <div class="cbt-teacher-panel">
                    <div class="cbt-teacher-toolbar">
                        <div class="cbt-teacher-search">
                            <span>⌕</span>
                            <input id="cbt-teacher-search" type="search" placeholder="Cari nama, NIP, atau email..."
                                value="${escapeHTML(state.search)}">
                        </div>
                        <select id="cbt-teacher-subject-filter" aria-label="Filter mata pelajaran">
                            <option value="">Semua Mata Pelajaran</option>
                            ${state.subjects.map(subject => {
                                const name = subjectName(subject);
                                return `<option value="${escapeHTML(name)}" ${state.subjectFilter === name ? 'selected' : ''}>${escapeHTML(name)}</option>`;
                            }).join('')}
                        </select>
                        <select id="cbt-teacher-status-filter" aria-label="Filter status">
                            <option value="all" ${state.statusFilter === 'all' ? 'selected' : ''}>Semua Status</option>
                            <option value="active" ${state.statusFilter === 'active' ? 'selected' : ''}>Aktif</option>
                            <option value="inactive" ${state.statusFilter === 'inactive' ? 'selected' : ''}>Nonaktif</option>
                        </select>
                        <button type="button" class="cbt-teacher-btn cbt-teacher-btn-light" data-action="refresh">↻ Muat Ulang</button>
                    </div>

                    <div class="cbt-teacher-table-wrap">
                        <table class="cbt-teacher-table">
                            <thead>
                                <tr>
                                    <th>No.</th><th>Nama Guru</th><th>NIP / NBM</th>
                                    <th>Mata Pelajaran</th><th>Status</th><th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>${renderRows()}</tbody>
                        </table>
                    </div>
                    <div class="cbt-teacher-table-footer">
                        Menampilkan <strong>${getFilteredTeachers().length}</strong> dari
                        <strong>${state.teachers.length}</strong> data guru
                    </div>
                </div>
                ${state.loading ? '<div class="cbt-teacher-loading">Memuat data guru...</div>' : ''}
            </section>`;
    };

    const refresh = async () => {
        state.loading = true;
        render();
        try {
            const result = await onRefresh();
            if (Array.isArray(result)) state.teachers = result.map(normalizeTeacher);
            else if (Array.isArray(result?.teachers)) state.teachers = result.teachers.map(normalizeTeacher);
        } catch (error) {
            console.error('Gagal memuat data guru:', error);
            alert(error.message || 'Gagal memuat data guru.');
        } finally {
            state.loading = false;
            render();
        }
    };

    const handleSubmit = async (form) => {
        const formData = new FormData(form);
        const data = {
            full_name: String(formData.get('full_name') || '').trim(),
            nip: String(formData.get('nip') || '').trim(),
            email: String(formData.get('email') || '').trim().toLowerCase(),
            password: String(formData.get('password') || ''),
            subject_ids: [...form.querySelectorAll('input[name="subjects"]:checked')].map(input => input.value),
            is_active: formData.get('is_active') === 'true',
            role: 'teacher'
        };

        if (!data.full_name || !data.email || (!state.editingId && data.password.length < 8)) {
            alert('Nama, email, dan password awal minimal 8 karakter wajib diisi.');
            return;
        }

        const submitButton = form.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        submitButton.textContent = 'Menyimpan...';

        try {
            if (state.editingId) {
                await onUpdate(state.editingId, data);
            } else {
                await onAdd(data);
            }
            closeModal();
            await refresh();
        } catch (error) {
            console.error('Gagal menyimpan data guru:', error);
            alert(error.message || 'Data guru gagal disimpan.');
            submitButton.disabled = false;
            submitButton.textContent = state.editingId ? 'Simpan Perubahan' : 'Simpan Guru';
        }
    };

    const handleClick = async (event) => {
        const button = event.target.closest('[data-action]');
        if (!button) return;

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (action === 'close-modal') return closeModal();
        if (action === 'back') return onBack();
        if (action === 'add') return renderModal();

        if (action === 'edit') {
            const teacher = state.teachers.find(item => String(item.id) === String(id));
            if (teacher) renderModal(teacher);
            return;
        }

        if (action === 'delete') {
            const teacher = state.teachers.find(item => String(item.id) === String(id));
            if (!teacher) return;
            if (teacher.is_active) {
                alert('Nonaktifkan akun guru terlebih dahulu sebelum menghapus permanen.');
                return;
            }
            const confirmation = prompt(
                `Penghapusan permanen akan menghapus akun login guru "${teacher.full_name}". Tindakan ini tidak dapat dibatalkan. Ketik HAPUS untuk melanjutkan.`
            );
            if (confirmation !== 'HAPUS') return;

            try {
                await onPermanentDelete(id);
                await refresh();
            } catch (error) {
                alert(error.message || 'Guru gagal dihapus permanen.');
            }
            return;
        }

        if (action === 'toggle') {
            const teacher = state.teachers.find(item => String(item.id) === String(id));
            if (!teacher) return;
            const nextStatus = !teacher.is_active;
            if (!confirm(`${nextStatus ? 'Aktifkan' : 'Nonaktifkan'} akun ${teacher.full_name}?`)) return;

            try {
                await onToggleStatus(id, nextStatus);
                await refresh();
            } catch (error) {
                alert(error.message || 'Status guru gagal diperbarui.');
            }
            return;
        }

        if (action === 'refresh') await refresh();
    };

    const handleInput = (event) => {
        if (event.target.id === 'cbt-teacher-search') {
            const cursor = event.target.selectionStart;
            state.search = event.target.value;
            render();
            const input = target.querySelector('#cbt-teacher-search');
            input?.focus();
            input?.setSelectionRange(cursor, cursor);
        }
    };

    const handleChange = (event) => {
        if (event.target.id === 'cbt-teacher-subject-filter') {
            state.subjectFilter = event.target.value;
            render();
        }
        if (event.target.id === 'cbt-teacher-status-filter') {
            state.statusFilter = event.target.value;
            render();
        }
    };

    const handleSubmitEvent = (event) => {
        if (event.target.id !== 'cbt-teacher-form') return;
        event.preventDefault();
        handleSubmit(event.target);
    };

    const handleOverlayClick = (event) => {
        if (event.target.id === 'cbt-teacher-modal') closeModal();
    };

    target.addEventListener('click', handleClick);
    target.addEventListener('input', handleInput);
    target.addEventListener('change', handleChange);
    target.addEventListener('submit', handleSubmitEvent);
    target.addEventListener('click', handleOverlayClick);

    render();

    return {
        refresh,
        setTeachers: (items = []) => {
            state.teachers = items.map(normalizeTeacher);
            render();
        },
        destroy: () => {
            target.removeEventListener('click', handleClick);
            target.removeEventListener('input', handleInput);
            target.removeEventListener('change', handleChange);
            target.removeEventListener('submit', handleSubmitEvent);
            target.innerHTML = '';
        }
    };
}

export function destroyDataGuru(target) {
    if (target) target.innerHTML = '';
}
