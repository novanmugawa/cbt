
/**
 * CBT ASTS - Manajemen Data Mata Pelajaran
 * Lokasi: src/pages/admin/DataMapel.js
 *
 * Fitur:
 * - Menampilkan data mata pelajaran
 * - Tambah, edit, hapus mata pelajaran
 * - Pencarian dan filter kelompok/status
 * - Mengaktifkan dan menonaktifkan mata pelajaran
 * - Callback untuk integrasi Supabase
 */

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[char]));

const normalizeSubject = (subject = {}) => ({
    id: subject.id ?? '',
    code: subject.code ?? subject.subject_code ?? '',
    name: subject.name ?? subject.subject_name ?? '',
    group: subject.group ?? subject.subject_group ?? 'Umum',
    description: subject.description ?? '',
    is_active: subject.is_active !== false
});

export function renderDataMapel(target, {
    subjects = [],
    loading = false,
    onAdd = async () => {},
    onUpdate = async () => {},
    onDelete = async () => {},
    onToggleStatus = async () => {},
    onRefresh = async () => {},
    onBack = () => {}
} = {}) {
    if (!target) return;

    const state = {
        subjects: subjects.map(normalizeSubject),
        search: '',
        groupFilter: '',
        statusFilter: 'all',
        loading,
        editingId: null
    };

    const groups = ['Umum', 'Kejuruan', 'Muatan Lokal', 'Pilihan', 'Lainnya'];

    const filteredSubjects = () => state.subjects.filter(subject => {
        const keyword = state.search.toLowerCase();

        const matchesSearch = [
            subject.code,
            subject.name,
            subject.group,
            subject.description
        ].join(' ').toLowerCase().includes(keyword);

        const matchesGroup = !state.groupFilter ||
            subject.group === state.groupFilter;

        const matchesStatus = state.statusFilter === 'all' ||
            (state.statusFilter === 'active' && subject.is_active) ||
            (state.statusFilter === 'inactive' && !subject.is_active);

        return matchesSearch && matchesGroup && matchesStatus;
    });

    const renderRows = () => {
        const rows = filteredSubjects();

        if (!rows.length) {
            return `
                <tr>
                    <td colspan="6" class="cbt-subject-empty">
                        <span>📚</span>
                        <strong>Data mata pelajaran tidak ditemukan</strong>
                        <small>Silakan ubah kata kunci atau filter pencarian.</small>
                    </td>
                </tr>`;
        }

        return rows.map((subject, index) => `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <span class="cbt-subject-code">${escapeHTML(subject.code || '-')}</span>
                </td>
                <td>
                    <div class="cbt-subject-name">
                        <strong>${escapeHTML(subject.name)}</strong>
                        ${subject.description
                            ? `<small>${escapeHTML(subject.description)}</small>`
                            : ''}
                    </div>
                </td>
                <td>
                    <span class="cbt-subject-group">
                        ${escapeHTML(subject.group)}
                    </span>
                </td>
                <td>
                    <span class="cbt-subject-status ${subject.is_active ? 'active' : 'inactive'}">
                        ${subject.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                </td>
                <td>
                    <div class="cbt-subject-actions">
                        <button type="button" data-action="edit"
                            data-id="${escapeHTML(subject.id)}" title="Edit">✏️</button>
                        <button type="button" data-action="toggle"
                            data-id="${escapeHTML(subject.id)}"
                            title="${subject.is_active ? 'Nonaktifkan' : 'Aktifkan'}">
                            ${subject.is_active ? '⏸️' : '▶️'}
                        </button>
                        <button type="button" class="danger" data-action="delete"
                            data-id="${escapeHTML(subject.id)}" title="Hapus">🗑️</button>
                    </div>
                </td>
            </tr>
        `).join('');
    };

    const renderModal = (subject = null) => {
        state.editingId = subject?.id ?? null;

        const current = subject || {
            code: '',
            name: '',
            group: 'Umum',
            description: '',
            is_active: true
        };

        const modal = document.createElement('div');
        modal.id = 'cbt-subject-modal';
        modal.className = 'cbt-subject-modal-overlay';

        modal.innerHTML = `
            <div class="cbt-subject-modal" role="dialog" aria-modal="true">
                <div class="cbt-subject-modal-header">
                    <div>
                        <h3>${subject ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}</h3>
                        <p>Lengkapi informasi mata pelajaran.</p>
                    </div>
                    <button type="button" data-action="close-modal">✕</button>
                </div>

                <form id="cbt-subject-form">
                    <div class="cbt-subject-form-grid">
                        <label class="cbt-subject-field">
                            <span>Kode Mata Pelajaran <b>*</b></span>
                            <input name="code" required maxlength="30"
                                value="${escapeHTML(current.code)}"
                                placeholder="Contoh: DDTJKT">
                        </label>

                        <label class="cbt-subject-field">
                            <span>Kelompok Mata Pelajaran <b>*</b></span>
                            <select name="group" required>
                                ${groups.map(group => `
                                    <option value="${escapeHTML(group)}"
                                        ${current.group === group ? 'selected' : ''}>
                                        ${escapeHTML(group)}
                                    </option>
                                `).join('')}
                            </select>
                        </label>

                        <label class="cbt-subject-field full">
                            <span>Nama Mata Pelajaran <b>*</b></span>
                            <input name="name" required maxlength="150"
                                value="${escapeHTML(current.name)}"
                                placeholder="Contoh: Dasar-Dasar Teknik Jaringan Komputer dan Telekomunikasi">
                        </label>

                        <label class="cbt-subject-field full">
                            <span>Keterangan</span>
                            <textarea name="description" rows="3"
                                maxlength="500"
                                placeholder="Keterangan tambahan mata pelajaran">${escapeHTML(current.description)}</textarea>
                        </label>

                        <label class="cbt-subject-field full">
                            <span>Status</span>
                            <select name="is_active">
                                <option value="true" ${current.is_active ? 'selected' : ''}>Aktif</option>
                                <option value="false" ${!current.is_active ? 'selected' : ''}>Nonaktif</option>
                            </select>
                        </label>
                    </div>

                    <div class="cbt-subject-modal-footer">
                        <button type="button" class="cbt-subject-btn light"
                            data-action="close-modal">Batal</button>
                        <button type="submit" class="cbt-subject-btn primary">
                            ${subject ? 'Simpan Perubahan' : 'Simpan Mata Pelajaran'}
                        </button>
                    </div>
                </form>
            </div>`;

        target.appendChild(modal);
        modal.querySelector('[name="code"]')?.focus();
    };

    const closeModal = () => {
        target.querySelector('#cbt-subject-modal')?.remove();
        state.editingId = null;
    };

    const render = () => {
        const activeCount = state.subjects.filter(s => s.is_active).length;
        const inactiveCount = state.subjects.length - activeCount;
        const groupCount = new Set(state.subjects.map(s => s.group)).size;

        target.innerHTML = `
            <section class="cbt-subject-page">

                <div class="cbt-subject-heading">
                    <div>
                        <button type="button" class="cbt-subject-back cbt-unified-back"
                            data-action="back"><span aria-hidden="true">←</span> Kembali</button>
                        <h2>Manajemen Mata Pelajaran</h2>
                        <p>Kelola daftar mata pelajaran untuk pelaksanaan ASTS.</p>
                    </div>

                    <button type="button" class="cbt-subject-btn primary"
                        data-action="add">+ Tambah Mata Pelajaran</button>
                </div>

                <div class="cbt-subject-stat-grid">
                    <div class="cbt-subject-stat">
                        <span>📚</span>
                        <div><small>Total Mata Pelajaran</small>
                            <strong>${state.subjects.length}</strong></div>
                    </div>
                    <div class="cbt-subject-stat">
                        <span>✅</span>
                        <div><small>Mata Pelajaran Aktif</small>
                            <strong>${activeCount}</strong></div>
                    </div>
                    <div class="cbt-subject-stat">
                        <span>⏸️</span>
                        <div><small>Mata Pelajaran Nonaktif</small>
                            <strong>${inactiveCount}</strong></div>
                    </div>
                    <div class="cbt-subject-stat">
                        <span>🗂️</span>
                        <div><small>Kelompok Mapel</small>
                            <strong>${groupCount}</strong></div>
                    </div>
                </div>

                <div class="cbt-subject-panel">
                    <div class="cbt-subject-toolbar">
                        <div class="cbt-subject-search">
                            <span>⌕</span>
                            <input id="cbt-subject-search" type="search"
                                value="${escapeHTML(state.search)}"
                                placeholder="Cari kode atau nama mata pelajaran...">
                        </div>

                        <select id="cbt-subject-group-filter">
                            <option value="">Semua Kelompok</option>
                            ${groups.map(group => `
                                <option value="${escapeHTML(group)}"
                                    ${state.groupFilter === group ? 'selected' : ''}>
                                    ${escapeHTML(group)}
                                </option>
                            `).join('')}
                        </select>

                        <select id="cbt-subject-status-filter">
                            <option value="all" ${state.statusFilter === 'all' ? 'selected' : ''}>Semua Status</option>
                            <option value="active" ${state.statusFilter === 'active' ? 'selected' : ''}>Aktif</option>
                            <option value="inactive" ${state.statusFilter === 'inactive' ? 'selected' : ''}>Nonaktif</option>
                        </select>

                        <button type="button" class="cbt-subject-btn light"
                            data-action="refresh">↻ Muat Ulang</button>
                    </div>

                    <div class="cbt-subject-table-wrap">
                        <table class="cbt-subject-table">
                            <thead>
                                <tr>
                                    <th>No.</th>
                                    <th>Kode</th>
                                    <th>Nama Mata Pelajaran</th>
                                    <th>Kelompok</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>${renderRows()}</tbody>
                        </table>
                    </div>

                    <div class="cbt-subject-footer">
                        Menampilkan <strong>${filteredSubjects().length}</strong>
                        dari <strong>${state.subjects.length}</strong> mata pelajaran
                    </div>
                </div>

                ${state.loading ? '<div class="cbt-subject-loading">Memuat data...</div>' : ''}
            </section>`;
    };

    const refresh = async () => {
        state.loading = true;
        render();

        try {
            const result = await onRefresh();

            if (Array.isArray(result)) {
                state.subjects = result.map(normalizeSubject);
            } else if (Array.isArray(result?.subjects)) {
                state.subjects = result.subjects.map(normalizeSubject);
            }
        } catch (error) {
            console.error('Gagal memuat mata pelajaran:', error);
            alert(error.message || 'Gagal memuat data mata pelajaran.');
        } finally {
            state.loading = false;
            render();
        }
    };

    const handleSubmit = async form => {
        const formData = new FormData(form);

        const data = {
            code: String(formData.get('code') || '').trim().toUpperCase(),
            name: String(formData.get('name') || '').trim(),
            group: String(formData.get('group') || 'Umum'),
            description: String(formData.get('description') || '').trim(),
            is_active: formData.get('is_active') === 'true'
        };

        if (!data.code || !data.name) {
            alert('Kode dan nama mata pelajaran wajib diisi.');
            return;
        }

        const duplicate = state.subjects.find(subject =>
            subject.code.toLowerCase() === data.code.toLowerCase() &&
            String(subject.id) !== String(state.editingId)
        );

        if (duplicate) {
            alert('Kode mata pelajaran sudah digunakan.');
            return;
        }

        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = 'Menyimpan...';

        try {
            if (state.editingId) {
                await onUpdate(state.editingId, data);
            } else {
                await onAdd(data);
            }

            closeModal();
            await refresh();
        } catch (error) {
            console.error('Gagal menyimpan mata pelajaran:', error);
            alert(error.message || 'Data mata pelajaran gagal disimpan.');
            button.disabled = false;
            button.textContent = state.editingId
                ? 'Simpan Perubahan'
                : 'Simpan Mata Pelajaran';
        }
    };

    const handleClick = async event => {
        const button = event.target.closest('[data-action]');
        if (!button) return;

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (action === 'back') return onBack();
        if (action === 'add') return renderModal();
        if (action === 'close-modal') return closeModal();

        if (action === 'refresh') {
            await refresh();
            return;
        }

        const subject = state.subjects.find(item => String(item.id) === String(id));
        if (!subject) return;

        if (action === 'edit') {
            renderModal(subject);
            return;
        }

        if (action === 'delete') {
            if (!confirm(`Hapus mata pelajaran "${subject.name}"? Pastikan belum digunakan pada ujian atau penugasan guru.`)) return;

            try {
                await onDelete(id);
                await refresh();
            } catch (error) {
                alert(error.message || 'Mata pelajaran gagal dihapus.');
            }
            return;
        }

        if (action === 'toggle') {
            const nextStatus = !subject.is_active;

            if (!confirm(`${nextStatus ? 'Aktifkan' : 'Nonaktifkan'} mata pelajaran "${subject.name}"?`)) return;

            try {
                await onToggleStatus(id, nextStatus);
                await refresh();
            } catch (error) {
                alert(error.message || 'Status mata pelajaran gagal diubah.');
            }
        }
    };

    const handleInput = event => {
        if (event.target.id !== 'cbt-subject-search') return;

        const cursor = event.target.selectionStart;
        state.search = event.target.value;
        render();

        const input = target.querySelector('#cbt-subject-search');
        input?.focus();
        input?.setSelectionRange(cursor, cursor);
    };

    const handleChange = event => {
        if (event.target.id === 'cbt-subject-group-filter') {
            state.groupFilter = event.target.value;
            render();
        }

        if (event.target.id === 'cbt-subject-status-filter') {
            state.statusFilter = event.target.value;
            render();
        }
    };

    const handleSubmitEvent = event => {
        if (event.target.id !== 'cbt-subject-form') return;
        event.preventDefault();
        handleSubmit(event.target);
    };

    const handleOverlayClick = event => {
        if (event.target.id === 'cbt-subject-modal') closeModal();
    };

    target.addEventListener('click', handleClick);
    target.addEventListener('input', handleInput);
    target.addEventListener('change', handleChange);
    target.addEventListener('submit', handleSubmitEvent);
    target.addEventListener('click', handleOverlayClick);

    render();

    return {
        refresh,
        setSubjects: items => {
            state.subjects = (items || []).map(normalizeSubject);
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

export function destroyDataMapel(target) {
    if (target) target.innerHTML = '';
}
