import { uploadQuestionMedia, getQuestionMediaPublicUrl, deleteQuestionMedia } from '../../services/storageService.js';


/**
 * CBT ASTS - Bank Soal
 * Lokasi: src/pages/admin/BankSoal.js
 *
 * Jenis soal:
 * - mcq   : Pilihan ganda
 * - essay : Esai
 *
 * Kunci jawaban hanya untuk pengelolaan Admin/Guru.
 * Jangan kirim kunci jawaban ke browser peserta ujian.
 */

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[char]));

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'];
const RUBRIC_ROWS = 4;

const parseEssayRubric = (value, totalPoints = 1) => {
    let parsed = value;
    if (typeof value === 'string') {
        try { parsed = JSON.parse(value); } catch { parsed = null; }
    }
    const rows = Array.isArray(parsed?.criteria) ? parsed.criteria : [];
    const normalized = rows.slice(0, RUBRIC_ROWS).map(item => ({
        name: String(item?.name ?? ''),
        description: String(item?.description ?? ''),
        points: Number(item?.points ?? 0)
    }));
    while (normalized.length < RUBRIC_ROWS) {
        normalized.push({ name: '', description: '', points: 0 });
    }
    if (!normalized.some(item => item.name || item.description || item.points)) {
        normalized[0] = { name: 'Kriteria utama', description: '', points: Number(totalPoints) || 1 };
    }
    return normalized;
};

const normalizeQuestion = (question = {}) => ({
    id: question.id ?? '',
    subject_id: question.subject_id ?? '',
    subject_name: question.subject_name ?? question.subject?.name ?? '',
    question_type: question.question_type ?? 'mcq',
    question_text: question.question_text ?? '',
    question_media: question.question_media ?? '',
    points: Number(question.points ?? 1),
    is_active: question.is_active !== false,
    essay_rubric: question.essay_rubric ?? '',
    options: Array.isArray(question.options)
        ? question.options.map((option, index) => ({
            option_label: option.option_label ?? OPTION_LABELS[index],
            option_text: option.option_text ?? '',
            option_media: option.option_media ?? '',
            is_correct: option.is_correct === true
        }))
        : []
});

export function renderBankSoal(target, {
    questions = [],
    subjects = [],
    loading = false,
    onAdd = async () => {},
    onUpdate = async () => {},
    onDelete = async () => {},
    onToggleStatus = async () => {},
    onImport = () => {},
    onRefresh = async () => {},
    onBack = () => {}
} = {}) {
    if (!target) return;

    const state = {
        questions: questions.map(normalizeQuestion),
        subjects,
        search: '',
        subjectFilter: '',
        typeFilter: 'all',
        statusFilter: 'all',
        loading,
        editingId: null
    };

    const getSubjectName = subject =>
        typeof subject === 'string' ? subject : (subject.name ?? subject.subject_name ?? '');

    const getFilteredQuestions = () => state.questions.filter(question => {
        const keyword = state.search.toLowerCase();

        const matchesSearch = [
            question.question_text,
            question.subject_name,
            question.question_type
        ].join(' ').toLowerCase().includes(keyword);

        const matchesSubject = !state.subjectFilter ||
            String(question.subject_id) === String(state.subjectFilter);

        const matchesType = state.typeFilter === 'all' ||
            question.question_type === state.typeFilter;

        const matchesStatus = state.statusFilter === 'all' ||
            (state.statusFilter === 'active' && question.is_active) ||
            (state.statusFilter === 'inactive' && !question.is_active);

        return matchesSearch && matchesSubject && matchesType && matchesStatus;
    });

    const renderRows = () => {
        const rows = getFilteredQuestions();

        if (!rows.length) {
            return `
                <tr>
                    <td colspan="7" class="cbt-question-empty">
                        <span>📝</span>
                        <strong>Soal belum tersedia</strong>
                        <small>Tambahkan soal baru atau ubah filter pencarian.</small>
                    </td>
                </tr>`;
        }

        return rows.map((question, index) => `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <div class="cbt-question-preview">
                        <strong>${escapeHTML(question.question_text.slice(0, 110))}${question.question_text.length > 110 ? '…' : ''}</strong>
                        ${question.question_media
                            ? '<small>🖼️ Memiliki media pendukung</small>'
                            : ''}
                    </div>
                </td>
                <td>${escapeHTML(question.subject_name || '-')}</td>
                <td>
                    <span class="cbt-question-type ${question.question_type}">
                        ${question.question_type === 'essay' ? 'Esai' : 'Pilihan Ganda'}
                    </span>
                </td>
                <td>${question.points} poin</td>
                <td>
                    <span class="cbt-question-status ${question.is_active ? 'active' : 'inactive'}">
                        ${question.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                </td>
                <td>
                    <div class="cbt-question-actions">
                        <button type="button" data-action="preview" data-id="${escapeHTML(question.id)}" title="Pratinjau soal">👁️</button>
                        <button type="button" data-action="edit" data-id="${escapeHTML(question.id)}" title="Edit">✏️</button>
                        <button type="button" data-action="toggle" data-id="${escapeHTML(question.id)}" title="Ubah status">${question.is_active ? '⏸️' : '▶️'}</button>
                        <button type="button" class="danger" data-action="delete" data-id="${escapeHTML(question.id)}" title="Hapus">🗑️</button>
                    </div>
                </td>
            </tr>
        `).join('');
    };

    const safeMediaUrl = value => {
        const url = String(value ?? '').trim();
        return /^https?:\/\//i.test(url) ? escapeHTML(url) : '';
    };

    const renderOptions = (options = []) => OPTION_LABELS.map((label, index) => {
        const option = options[index] || {};
        const media = safeMediaUrl(option.option_media);
        return `
            <div class="cbt-question-option-row">
                <label class="cbt-question-option-correct" title="Tandai sebagai kunci jawaban">
                    <input type="radio" name="correct_option" value="${label}"
                        ${option.is_correct ? 'checked' : ''}>
                    <strong>${label}</strong>
                </label>
                <div class="cbt-question-option-inputs">
                    <input type="text" name="option_${label}" maxlength="1000"
                        value="${escapeHTML(option.option_text || '')}"
                        placeholder="Isi pilihan jawaban ${label}">
                    <input type="url" name="option_media_${label}"
                        value="${escapeHTML(option.option_media || '')}"
                        placeholder="URL gambar pilihan (opsional)">
                    <input type="file" name="option_media_file_${label}" data-image-upload
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        aria-label="Upload gambar pilihan ${label}">
                    <img class="cbt-question-upload-preview" data-preview-image
                        alt="Pratinjau gambar pilihan ${label}" src="${media}" ${media ? '' : 'hidden'}>
                </div>
            </div>`;
    }).join('');

    const renderModal = (question = null) => {
        const current = question || {
            subject_id: state.subjectFilter || '',
            question_type: 'mcq',
            question_text: '',
            question_media: '',
            points: 1,
            is_active: true,
            essay_rubric: '',
            options: OPTION_LABELS.map(label => ({
                option_label: label,
                option_text: '',
                is_correct: false
            }))
        };

        state.editingId = question?.id ?? null;
        const rubricRows = parseEssayRubric(current.essay_rubric, current.points);

        const modal = document.createElement('div');
        modal.id = 'cbt-question-modal';
        modal.className = 'cbt-question-modal-overlay';

        modal.innerHTML = `
            <div class="cbt-question-modal" role="dialog" aria-modal="true">
                <div class="cbt-question-modal-header">
                    <div>
                        <h3>${question ? 'Edit Soal' : 'Tambah Soal Baru'}</h3>
                        <p>Masukkan materi soal dan pengaturan penilaian.</p>
                    </div>
                    <button type="button" data-action="close-modal">✕</button>
                </div>

                <form id="cbt-question-form">
                    <div class="cbt-question-form-grid">
                        <label class="cbt-question-field">
                            <span>Mata Pelajaran <b>*</b></span>
                            <select name="subject_id" required>
                                <option value="">Pilih mata pelajaran</option>
                                ${state.subjects.map(subject => {
                                    const id = subject.id ?? '';
                                    const name = getSubjectName(subject);
                                    return `<option value="${escapeHTML(id)}"
                                        ${String(current.subject_id) === String(id) ? 'selected' : ''}>
                                        ${escapeHTML(name)}
                                    </option>`;
                                }).join('')}
                            </select>
                        </label>

                        <label class="cbt-question-field">
                            <span>Jenis Soal <b>*</b></span>
                            <select name="question_type" id="cbt-question-type">
                                <option value="mcq" ${current.question_type === 'mcq' ? 'selected' : ''}>Pilihan Ganda</option>
                                <option value="essay" ${current.question_type === 'essay' ? 'selected' : ''}>Esai</option>
                            </select>
                        </label>

                        <label class="cbt-question-field full">
                            <span>Pertanyaan / Teks Soal <b>*</b></span>
                            <textarea name="question_text" required rows="5"
                                maxlength="10000"
                                placeholder="Tuliskan pertanyaan atau materi soal...">${escapeHTML(current.question_text)}</textarea>
                        </label>

                        <div class="cbt-question-field full cbt-question-media-field">
                            <span>Gambar Soal (opsional)</span>
                            <input type="url" name="question_media"
                                value="${escapeHTML(current.question_media)}"
                                placeholder="Tempel URL gambar jika sudah tersedia">
                            <span class="cbt-question-upload-separator">atau pilih gambar dari perangkat</span>
                            <input type="file" name="question_media_file" data-image-upload
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                aria-label="Upload gambar soal">
                            <img class="cbt-question-upload-preview" data-preview-image
                                alt="Pratinjau gambar soal" src="${safeMediaUrl(current.question_media)}"
                                ${safeMediaUrl(current.question_media) ? '' : 'hidden'}>
                            <small>Format JPG, PNG, WEBP, GIF. Ukuran maksimal 5 MB.</small>
                        </div>

                        <label class="cbt-question-field">
                            <span>Bobot Nilai <b>*</b></span>
                            <input type="number" name="points" min="0.1" max="1000"
                                step="0.1" required value="${escapeHTML(current.points)}">
                        </label>

                        <label class="cbt-question-field">
                            <span>Status Soal</span>
                            <select name="is_active">
                                <option value="true" ${current.is_active ? 'selected' : ''}>Aktif</option>
                                <option value="false" ${!current.is_active ? 'selected' : ''}>Nonaktif</option>
                            </select>
                        </label>

                        <div class="cbt-question-field full" id="cbt-question-options"
                            ${current.question_type === 'essay' ? 'hidden' : ''}>
                            <span>Pilihan Jawaban</span>
                            <div class="cbt-question-option-info">
                                Pilih radio pada huruf jawaban yang benar.
                            </div>
                            <div class="cbt-question-options-list">
                                ${renderOptions(current.options)}
                            </div>
                        </div>

                        <div class="cbt-question-field full cbt-essay-rubric-builder" id="cbt-question-rubric"
                            ${current.question_type !== 'essay' ? 'hidden' : ''}>
                            <div class="cbt-essay-rubric-heading">
                                <span>Rubrik / Pedoman Penilaian Esai</span>
                                <small>Isi kriteria dan alokasikan poin. Total poin rubrik harus sama dengan bobot soal.</small>
                            </div>
                            <div class="cbt-essay-rubric-list">
                                ${rubricRows.map((item, index) => `
                                    <div class="cbt-essay-rubric-row">
                                        <label>
                                            <span>Kriteria ${index + 1}</span>
                                            <input type="text" name="rubric_name_${index}" maxlength="120"
                                                value="${escapeHTML(item.name)}" placeholder="Contoh: Ketepatan konsep">
                                        </label>
                                        <label>
                                            <span>Pedoman penilaian</span>
                                            <input type="text" name="rubric_description_${index}" maxlength="500"
                                                value="${escapeHTML(item.description)}" placeholder="Jelaskan indikator jawaban yang dinilai">
                                        </label>
                                        <label class="cbt-essay-rubric-points">
                                            <span>Poin</span>
                                            <input type="number" name="rubric_points_${index}" min="0" max="1000" step="0.1"
                                                value="${item.points || ''}" placeholder="0">
                                        </label>
                                    </div>
                                `).join('')}
                            </div>
                            <small>Minimal satu kriteria harus diisi. Jumlah poin semua kriteria harus sama dengan bobot soal.</small>
                        </div>
                    </div>

                    <div class="cbt-question-modal-footer">
                        <button type="button" class="cbt-question-btn light"
                            data-action="close-modal">Batal</button>
                        ${question ? `<button type="submit" name="save_mode" value="copy" class="cbt-question-btn light">Simpan sebagai Soal Baru</button>` : ''}
                        <button type="submit" name="save_mode" value="normal" class="cbt-question-btn primary">
                            ${question ? 'Simpan Perubahan' : 'Simpan Soal'}
                        </button>
                    </div>
                </form>
            </div>`;

        target.appendChild(modal);
        modal.querySelector('[name="question_text"]')?.focus();
    };

    const renderPreviewModal = question => {
        const modal = document.createElement('div');
        modal.id = 'cbt-question-modal';
        modal.className = 'cbt-question-modal-overlay';

        const safeMedia = value => {
            const url = String(value ?? '').trim();
            return /^https?:\/\//i.test(url) ? escapeHTML(url) : '';
        };
        const questionMedia = safeMedia(question.question_media);
        const options = question.question_type === 'essay'
            ? ''
            : question.options.filter(option => option.option_text || option.option_media).map(option => {
                const media = safeMedia(option.option_media);
                return `
                    <div class="cbt-question-preview-option">
                        <span class="cbt-question-preview-radio" aria-hidden="true"></span>
                        <div class="cbt-question-preview-option-content">
                            ${option.option_text ? `<div>${escapeHTML(option.option_text)}</div>` : ''}
                            ${media ? `<img src="${media}" alt="Media pilihan jawaban" loading="lazy">` : ''}
                        </div>
                    </div>`;
            }).join('');

        modal.innerHTML = `
            <div class="cbt-question-modal cbt-question-preview-modal" role="dialog" aria-modal="true" aria-labelledby="cbt-question-preview-title">
                <div class="cbt-question-modal-header">
                    <div>
                        <h3 id="cbt-question-preview-title">Pratinjau Soal</h3>
                        <p>${escapeHTML(question.subject_name || 'Mata pelajaran tidak tersedia')} · ${question.question_type === 'essay' ? 'Esai' : 'Pilihan Ganda'} · ${escapeHTML(question.points)} poin</p>
                    </div>
                    <button type="button" data-action="close-modal" aria-label="Tutup pratinjau">✕</button>
                </div>
                <div class="cbt-question-preview-body">
                    ${!question.is_active ? '<div class="cbt-question-preview-inactive">Soal ini berstatus nonaktif.</div>' : ''}
                    <div class="cbt-question-preview-text">${escapeHTML(question.question_text)}</div>
                    ${questionMedia ? `<img class="cbt-question-preview-media" src="${questionMedia}" alt="Media pendukung soal" loading="lazy">` : ''}
                    ${question.question_type === 'essay'
                        ? '<div class="cbt-question-preview-essay"><span>Area jawaban esai peserta</span><div></div></div>'
                        : `<div class="cbt-question-preview-options">${options || '<p class="cbt-question-preview-empty">Pilihan jawaban belum diisi.</p>'}</div>`}
                </div>
                <div class="cbt-question-modal-footer">
                    <span class="cbt-question-preview-note">Mode pratinjau — tidak menyimpan jawaban atau nilai.</span>
                    <button type="button" class="cbt-question-btn primary" data-action="close-modal">Tutup</button>
                </div>
            </div>`;

        target.appendChild(modal);
        modal.querySelector('[data-action="close-modal"]')?.focus();
    };

    const closeModal = () => {
        const modal = target.querySelector('#cbt-question-modal');
        modal?.querySelectorAll('img[data-object-url]').forEach(image => {
            URL.revokeObjectURL(image.dataset.objectUrl);
        });
        modal?.remove();
        state.editingId = null;
    };

    const render = () => {
        const activeCount = state.questions.filter(q => q.is_active).length;
        const mcqCount = state.questions.filter(q => q.question_type === 'mcq').length;
        const essayCount = state.questions.filter(q => q.question_type === 'essay').length;

        target.innerHTML = `
            <section class="cbt-question-page">
                <div class="cbt-question-heading">
                    <div>
                        <button type="button" class="cbt-question-back cbt-unified-back" data-action="back"><span aria-hidden="true">←</span> Kembali</button>
                        <h2>Bank Soal</h2>
                        <p>Kelola soal pilihan ganda dan esai untuk ujian ASTS.</p>
                    </div>
                    <div class="cbt-question-heading-actions">
                        <button type="button" class="cbt-question-btn" data-action="import">
                            Import Soal
                        </button>
                        <button type="button" class="cbt-question-btn primary" data-action="add">
                            + Tambah Soal
                        </button>
                    </div>
                </div>

                <div class="cbt-question-stat-grid">
                    <div class="cbt-question-stat">
                        <span>📝</span>
                        <div><small>Total Soal</small><strong>${state.questions.length}</strong></div>
                    </div>
                    <div class="cbt-question-stat">
                        <span>☑️</span>
                        <div><small>Pilihan Ganda</small><strong>${mcqCount}</strong></div>
                    </div>
                    <div class="cbt-question-stat">
                        <span>✍️</span>
                        <div><small>Esai</small><strong>${essayCount}</strong></div>
                    </div>
                    <div class="cbt-question-stat">
                        <span>✅</span>
                        <div><small>Soal Aktif</small><strong>${activeCount}</strong></div>
                    </div>
                </div>

                <div class="cbt-question-panel">
                    <div class="cbt-question-toolbar">
                        <div class="cbt-question-search">
                            <span>⌕</span>
                            <input id="cbt-question-search" type="search"
                                value="${escapeHTML(state.search)}"
                                placeholder="Cari teks soal...">
                        </div>

                        <select id="cbt-question-subject-filter">
                            <option value="">Semua Mata Pelajaran</option>
                            ${state.subjects.map(subject => {
                                const id = subject.id ?? '';
                                return `<option value="${escapeHTML(id)}"
                                    ${String(state.subjectFilter) === String(id) ? 'selected' : ''}>
                                    ${escapeHTML(getSubjectName(subject))}
                                </option>`;
                            }).join('')}
                        </select>

                        <select id="cbt-question-type-filter">
                            <option value="all" ${state.typeFilter === 'all' ? 'selected' : ''}>Semua Jenis</option>
                            <option value="mcq" ${state.typeFilter === 'mcq' ? 'selected' : ''}>Pilihan Ganda</option>
                            <option value="essay" ${state.typeFilter === 'essay' ? 'selected' : ''}>Esai</option>
                        </select>

                        <select id="cbt-question-status-filter">
                            <option value="all" ${state.statusFilter === 'all' ? 'selected' : ''}>Semua Status</option>
                            <option value="active" ${state.statusFilter === 'active' ? 'selected' : ''}>Aktif</option>
                            <option value="inactive" ${state.statusFilter === 'inactive' ? 'selected' : ''}>Nonaktif</option>
                        </select>

                        <button type="button" class="cbt-question-btn light"
                            data-action="refresh">↻ Muat Ulang</button>
                    </div>

                    <div class="cbt-question-table-wrap">
                        <table class="cbt-question-table">
                            <thead>
                                <tr>
                                    <th>No.</th><th>Pertanyaan</th><th>Mata Pelajaran</th>
                                    <th>Jenis</th><th>Bobot</th><th>Status</th><th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>${renderRows()}</tbody>
                        </table>
                    </div>

                    <div class="cbt-question-footer">
                        Menampilkan <strong>${getFilteredQuestions().length}</strong>
                        dari <strong>${state.questions.length}</strong> soal
                    </div>
                </div>
                ${state.loading ? '<div class="cbt-question-loading">Memuat bank soal...</div>' : ''}
            </section>`;
    };

    const refresh = async () => {
        state.loading = true;
        render();

        try {
            const result = await onRefresh();
            if (Array.isArray(result)) {
                state.questions = result.map(normalizeQuestion);
            } else if (Array.isArray(result?.questions)) {
                state.questions = result.questions.map(normalizeQuestion);
            }
        } catch (error) {
            console.error('Gagal memuat bank soal:', error);
            alert(error.message || 'Gagal memuat bank soal.');
        } finally {
            state.loading = false;
            render();
        }
    };

    const handleSubmit = async (form, submitter) => {
        const formData = new FormData(form);
        const saveAsCopy = submitter?.value === 'copy';
        const type = String(formData.get('question_type'));

        const data = {
            subject_id: String(formData.get('subject_id') || ''),
            question_type: type,
            question_text: String(formData.get('question_text') || '').trim(),
            question_media: String(formData.get('question_media') || '').trim() || null,
            points: Number(formData.get('points')),
            is_active: formData.get('is_active') === 'true',
            essay_rubric: null,
            options: []
        };

        if (!data.subject_id || !data.question_text) {
            alert('Mata pelajaran dan teks soal wajib diisi.');
            return;
        }

        if (!Number.isFinite(data.points) || data.points <= 0 || data.points > 1000) {
            alert('Bobot nilai harus lebih besar dari 0 dan maksimal 1.000 poin.');
            return;
        }

        // Validasi ulang file sebelum upload agar file yang lolos hanya format
        // gambar yang didukung dan tidak melebihi batas Storage 5 MB.
        const imageFields = [
            formData.get('question_media_file'),
            ...(type === 'mcq' ? OPTION_LABELS.map(label => formData.get(`option_media_file_${label}`)) : [])
        ].filter(file => file instanceof File && file.size > 0);
        const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        const invalidImage = imageFields.find(file =>
            !allowedImageTypes.includes(file.type) || file.size > 5 * 1024 * 1024
        );
        if (invalidImage) {
            alert('Gambar harus berformat JPG, PNG, WEBP, atau GIF dengan ukuran maksimal 5 MB.');
            return;
        }

        if (type === 'essay') {
            const criteria = Array.from({ length: RUBRIC_ROWS }, (_, index) => ({
                name: String(formData.get(`rubric_name_${index}`) || '').trim(),
                description: String(formData.get(`rubric_description_${index}`) || '').trim(),
                points: Number(formData.get(`rubric_points_${index}`) || 0)
            })).filter(item => item.name || item.description || item.points > 0);

            if (!criteria.length || criteria.some(item =>
                !item.name || !item.description || !Number.isFinite(item.points) || item.points <= 0
            )) {
                alert('Isi nama kriteria, pedoman penilaian, dan poin untuk setiap kriteria yang digunakan.');
                return;
            }
            const totalRubricPoints = criteria.reduce((sum, item) => sum + item.points, 0);
            if (Math.abs(totalRubricPoints - data.points) > 0.001) {
                alert(`Total poin rubrik (${totalRubricPoints}) harus sama dengan bobot soal (${data.points}).`);
                return;
            }
            data.essay_rubric = JSON.stringify({ criteria });
        }

        if (type === 'mcq') {
            const correct = form.querySelector('input[name="correct_option"]:checked')?.value;

            data.options = OPTION_LABELS.map(label => ({
                option_label: label,
                option_text: String(formData.get(`option_${label}`) || '').trim(),
                option_media: String(formData.get(`option_media_${label}`) || '').trim() || null,
                is_correct: label === correct
            }));

            if (data.options.some(option => !option.option_text)) {
                alert('Semua pilihan jawaban A sampai E wajib diisi.');
                return;
            }

            if (!correct) {
                alert('Pilih satu kunci jawaban yang benar.');
                return;
            }
        }

        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = saveAsCopy ? 'Membuat salinan...' : 'Menyimpan...';
        form.querySelectorAll('button[type="submit"]').forEach(item => { item.disabled = true; });

        const uploadedPaths = [];
        try {
            const uploadImage = async file => {
                if (!(file instanceof File) || !file.size) return null;
                const uploaded = await uploadQuestionMedia(file, `draft-${crypto.randomUUID()}`);
                uploadedPaths.push(uploaded.path);
                return getQuestionMediaPublicUrl(uploaded.path);
            };

            const questionFile = formData.get('question_media_file');
            if (questionFile instanceof File && questionFile.size) {
                data.question_media = await uploadImage(questionFile);
            }

            if (type === 'mcq') {
                for (const option of data.options) {
                    const optionFile = formData.get(`option_media_file_${option.option_label}`);
                    if (optionFile instanceof File && optionFile.size) {
                        option.option_media = await uploadImage(optionFile);
                    }
                }
            }

            if (state.editingId && !saveAsCopy) {
                await onUpdate(state.editingId, data);
            } else {
                await onAdd(data);
            }

            closeModal();
            await refresh();
        } catch (error) {
            console.error('Gagal menyimpan soal:', error);
            if (uploadedPaths.length) {
                await Promise.allSettled(uploadedPaths.map(path => deleteQuestionMedia(path)));
            }
            alert(error.message || 'Soal gagal disimpan.');
            form.querySelectorAll('button[type="submit"]').forEach(item => { item.disabled = false; });
            button.textContent = saveAsCopy
                ? 'Simpan sebagai Soal Baru'
                : (state.editingId ? 'Simpan Perubahan' : 'Simpan Soal');
        }
    };

    const handleClick = async event => {
        const button = event.target.closest('[data-action]');
        if (!button) return;

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (action === 'back') return onBack();
        if (action === 'import') return onImport();
        if (action === 'add') return renderModal();
        if (action === 'close-modal') return closeModal();

        if (action === 'refresh') {
            await refresh();
            return;
        }

        const question = state.questions.find(item => String(item.id) === String(id));
        if (!question) return;

        if (action === 'preview') {
            renderPreviewModal(question);
            return;
        }

        if (action === 'edit') {
            renderModal(question);
            return;
        }

        if (action === 'delete') {
            if (!confirm('Hapus soal ini dari bank soal? Pastikan soal tidak sedang digunakan dalam ujian aktif.')) return;

            try {
                await onDelete(id);
                await refresh();
            } catch (error) {
                alert(error.message || 'Soal gagal dihapus.');
            }
            return;
        }

        if (action === 'toggle') {
            const nextStatus = !question.is_active;
            if (!confirm(`${nextStatus ? 'Aktifkan' : 'Nonaktifkan'} soal ini?`)) return;

            try {
                await onToggleStatus(id, nextStatus);
                await refresh();
            } catch (error) {
                alert(error.message || 'Status soal gagal diubah.');
            }
        }
    };

    const handleInput = event => {
        if (event.target.id !== 'cbt-question-search') return;

        const cursor = event.target.selectionStart;
        state.search = event.target.value;
        render();

        const input = target.querySelector('#cbt-question-search');
        input?.focus();
        input?.setSelectionRange(cursor, cursor);
    };

    const handleChange = event => {
        if (event.target.matches('input[type="file"][data-image-upload]')) {
            const file = event.target.files?.[0];
            const preview = event.target.parentElement?.querySelector('[data-preview-image]') ||
                event.target.closest('.cbt-question-media-field')?.querySelector('[data-preview-image]');
            if (preview) {
                if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
                if (!file) {
                    preview.removeAttribute('src');
                    preview.hidden = true;
                } else {
                    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
                    if (!allowed.includes(file.type) || file.size > 5 * 1024 * 1024) {
                        alert('Pilih JPG, PNG, WEBP, atau GIF dengan ukuran maksimal 5 MB.');
                        event.target.value = '';
                        preview.removeAttribute('src');
                        preview.hidden = true;
                        return;
                    }
                    const objectUrl = URL.createObjectURL(file);
                    preview.src = objectUrl;
                    preview.dataset.objectUrl = objectUrl;
                    preview.hidden = false;
                }
            }
        }

        if (event.target.id === 'cbt-question-subject-filter') {
            state.subjectFilter = event.target.value;
            render();
        }

        if (event.target.id === 'cbt-question-type-filter') {
            state.typeFilter = event.target.value;
            render();
        }

        if (event.target.id === 'cbt-question-status-filter') {
            state.statusFilter = event.target.value;
            render();
        }

        if (event.target.id === 'cbt-question-type') {
            const isEssay = event.target.value === 'essay';
            const options = target.querySelector('#cbt-question-options');
            const rubric = target.querySelector('#cbt-question-rubric');

            if (options) options.hidden = isEssay;
            if (rubric) rubric.hidden = !isEssay;
        }
    };

    const handleSubmitEvent = event => {
        if (event.target.id !== 'cbt-question-form') return;
        event.preventDefault();
        handleSubmit(event.target, event.submitter);
    };

    const handleOverlayClick = event => {
        if (event.target.id === 'cbt-question-modal') closeModal();
    };

    target.addEventListener('click', handleClick);
    target.addEventListener('input', handleInput);
    target.addEventListener('change', handleChange);
    target.addEventListener('submit', handleSubmitEvent);
    target.addEventListener('click', handleOverlayClick);

    render();

    return {
        refresh,
        setQuestions: items => {
            state.questions = (items || []).map(normalizeQuestion);
            render();
        },
        setSubjects: items => {
            state.subjects = items || [];
            render();
        },
        destroy: () => {
            target.removeEventListener('click', handleClick);
            target.removeEventListener('click', handleOverlayClick);
            target.removeEventListener('input', handleInput);
            target.removeEventListener('change', handleChange);
            target.removeEventListener('submit', handleSubmitEvent);
            target.innerHTML = '';
        }
    };
}

export function destroyBankSoal(target) {
    if (target) target.innerHTML = '';
}
