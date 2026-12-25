
import { getAdminQuestionAvailability } from '../../services/adminService.js';

const escapeHTML = value =>
    String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);

const toLocalDateTime = value => {
    if (!value) return '';

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    const offset = date.getTimezoneOffset();
    return new Date(date.getTime() - offset * 60000)
        .toISOString()
        .slice(0, 16);
};

const defaultSettings = (academicPeriod = null) => ({
    title: '',
    description: '',
    academic_year: academicPeriod?.name || '',
    semester: academicPeriod?.semester || '',
    subject_id: '',
    class_ids: [],
    start_time: '',
    end_time: '',
    duration_minutes: 90,
    token: '',
    max_mcq_questions: 50,
    max_essay_questions: 10,
    randomize_questions: true,
    randomize_options: true,
    show_result_immediately: false,
    fullscreen_required: true,
    max_violations: 3,
    heartbeat_seconds: 20,
    status: 'draft',
    is_active: true
});

const validateSettings = settings => {
    const errors = [];

    if (!settings.title.trim()) errors.push('Nama ujian wajib diisi.');
    if (!settings.academic_year?.trim()) errors.push('Tahun pelajaran belum tersedia. Periksa periode akademik aktif.');
    if (!settings.semester?.trim()) errors.push('Semester belum tersedia. Periksa periode akademik aktif.');
    if (!settings.subject_id) errors.push('Mata pelajaran wajib dipilih.');
    if (!settings.class_ids.length) errors.push('Pilih minimal satu kelas peserta.');
    if (!settings.start_time || !settings.end_time) {
        errors.push('Jadwal mulai dan selesai wajib diisi.');
    }

    const start = new Date(settings.start_time).getTime();
    const end = new Date(settings.end_time).getTime();

    if (settings.start_time && settings.end_time && end <= start) {
        errors.push('Waktu selesai harus lebih besar daripada waktu mulai.');
    }

    if (!Number.isFinite(Number(settings.duration_minutes)) ||
        Number(settings.duration_minutes) < 1) {
        errors.push('Durasi ujian minimal 1 menit.');
    }

    if (!Number.isInteger(Number(settings.max_violations)) ||
        Number(settings.max_violations) < 1 ||
        Number(settings.max_violations) > 10) {
        errors.push('Batas pelanggaran harus berupa bilangan bulat 1 sampai 10.');
    }

    if (!Number.isInteger(Number(settings.max_mcq_questions)) ||
        Number(settings.max_mcq_questions) < 0 ||
        Number(settings.max_mcq_questions) > 50) {
        errors.push('Jumlah soal pilihan ganda harus 0 sampai 50.');
    }

    if (!Number.isInteger(Number(settings.max_essay_questions)) ||
        Number(settings.max_essay_questions) < 0 ||
        Number(settings.max_essay_questions) > 10) {
        errors.push('Jumlah soal esai harus 0 sampai 10.');
    }

    if (Number(settings.max_mcq_questions) + Number(settings.max_essay_questions) < 1) {
        errors.push('Ujian harus memiliki minimal satu soal.');
    }

    if (Number(settings.heartbeat_seconds) < 5) {
        errors.push('Interval heartbeat minimal 5 detik.');
    }

    if (settings.token && !/^[A-Za-z0-9-]{4,20}$/.test(settings.token)) {
        errors.push('Token harus terdiri dari 4–20 karakter huruf, angka, atau tanda hubung.');
    }

    return errors;
};

export const renderPengaturanUjian = (target, {
    exams = [],
    subjects = [],
    classes = [],
    loading = false,
    onAdd,
    onUpdate,
    onDelete,
    onRefresh,
    onBack,
    academicPeriod = null
} = {}) => {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) return;

    let examList = [...exams];
    let selectedExamId = '';
    let formSettings = defaultSettings(academicPeriod);
    let saving = false;

    const subjectOptions = selected =>
        subjects.map(subject => `
            <option value="${escapeHTML(subject.id)}"
                ${String(selected) === String(subject.id) ? 'selected' : ''}>
                ${escapeHTML(subject.name)}
            </option>
        `).join('');

    const classCheckboxes = selectedIds =>
        classes.map(item => `
            <label class="cbt-exam-class-option">
                <input type="checkbox" name="class_ids"
                    value="${escapeHTML(item.id)}"
                    ${selectedIds.includes(item.id) ? 'checked' : ''}>
                <span>
                    <strong>${escapeHTML(item.name)}</strong>
                    <small>${escapeHTML(item.major || item.grade || '')}</small>
                </span>
            </label>
        `).join('');

    const statusLabel = status => ({
        draft: 'Draft',
        published: 'Terjadwal',
        active: 'Berlangsung',
        closed: 'Selesai',
        archived: 'Diarsipkan'
    })[status] || status;

    const renderList = () => {
        const list = container.querySelector('.cbt-exam-list');

        if (!list) return;

        if (!examList.length) {
            list.innerHTML = `
                <div class="cbt-exam-empty">
                    Belum ada ujian. Klik tombol Buat Ujian untuk menambahkan.
                </div>
            `;
            return;
        }

        list.innerHTML = examList.map(exam => `
            <article class="cbt-exam-card">
                <div class="cbt-exam-card-info">
                    <span class="cbt-exam-status cbt-exam-status-${escapeHTML(exam.status || 'draft')}">
                        ${escapeHTML(statusLabel(exam.status || 'draft'))}
                    </span>
                    <h3>${escapeHTML(exam.title)}</h3>
                    <p>${escapeHTML(exam.subject_name || 'Mata pelajaran belum ditentukan')}</p>
                    <small>
                        ${escapeHTML(exam.academic_year || '')}
                        · ${Number(exam.duration_minutes || 0)} menit
                    </small>
                </div>
                <div class="cbt-exam-card-actions">
                    <button type="button" data-action="edit"
                        data-id="${escapeHTML(exam.id)}">Atur</button>
                    <button type="button" data-action="delete"
                        data-id="${escapeHTML(exam.id)}">Hapus</button>
                </div>
            </article>
        `).join('');
    };

    const renderForm = () => {
        const form = container.querySelector('.cbt-exam-form');
        if (!form) return;

        const settings = formSettings;

        form.innerHTML = `
            <div class="cbt-exam-form-heading">
                <div>
                    <span class="cbt-exam-eyebrow">KONFIGURASI</span>
                    <h3>${selectedExamId ? 'Edit Pengaturan Ujian' : 'Buat Ujian Baru'}</h3>
                </div>
                <button type="button" class="cbt-exam-close">Tutup</button>
            </div>

            <form class="cbt-exam-settings-form">
                <div class="cbt-exam-section">
                    <h4>Identitas Ujian</h4>
                    <div class="cbt-exam-grid">
                        <label class="cbt-exam-field cbt-exam-full">
                            Nama Ujian *
                            <input name="title" required maxlength="150"
                                value="${escapeHTML(settings.title)}"
                                placeholder="Contoh: ASTS Genap DDTJKT">
                        </label>

                        <label class="cbt-exam-field cbt-exam-full">
                            Deskripsi
                            <textarea name="description" rows="3"
                                placeholder="Petunjuk atau keterangan ujian">${escapeHTML(settings.description)}</textarea>
                        </label>

                        <label class="cbt-exam-field">
                            Tahun Pelajaran
                            <input name="academic_year" readonly
                                value="${escapeHTML(settings.academic_year)}">
                        </label>

                        <label class="cbt-exam-field">
                            Semester
                            <input name="semester" readonly value="${escapeHTML(settings.semester)}">
                        </label>

                        <label class="cbt-exam-field cbt-exam-full">
                            Mata Pelajaran *
                            <select name="subject_id" required>
                                <option value="">Pilih mata pelajaran</option>
                                ${subjectOptions(settings.subject_id)}
                            </select>
                        </label>
                    </div>
                </div>

                <div class="cbt-exam-section">
                    <h4>Peserta Ujian</h4>
                    <p>Pilih kelas yang berhak mengikuti ujian ini.</p>
                    <div class="cbt-exam-class-list">
                        ${classCheckboxes(settings.class_ids)}
                    </div>
                    <div class="cbt-exam-selected-count">
                        ${settings.class_ids.length} kelas dipilih
                    </div>
                </div>

                <div class="cbt-exam-section">
                    <h4>Jadwal dan Durasi</h4>
                    <div class="cbt-exam-grid">
                        <label class="cbt-exam-field">
                            Waktu Mulai *
                            <input type="datetime-local" name="start_time" required
                                value="${escapeHTML(toLocalDateTime(settings.start_time))}">
                        </label>

                        <label class="cbt-exam-field">
                            Waktu Selesai *
                            <input type="datetime-local" name="end_time" required
                                value="${escapeHTML(toLocalDateTime(settings.end_time))}">
                        </label>

                        <label class="cbt-exam-field">
                            Durasi (menit) *
                            <input type="number" name="duration_minutes" min="1" max="600"
                                value="${escapeHTML(settings.duration_minutes)}" required>
                        </label>

                        <label class="cbt-exam-field">
                            Jumlah Soal Pilihan Ganda
                            <input type="number" name="max_mcq_questions" min="0" max="50"
                                value="${escapeHTML(settings.max_mcq_questions)}" required>
                        </label>

                        <label class="cbt-exam-field">
                            Jumlah Soal Esai
                            <input type="number" name="max_essay_questions" min="0" max="10"
                                value="${escapeHTML(settings.max_essay_questions)}" required>
                        </label>
                    </div>
                    <div class="cbt-exam-question-availability" aria-live="polite">
                        Pilih mata pelajaran untuk memeriksa ketersediaan soal aktif.
                    </div>
                </div>

                <div class="cbt-exam-section">
                    <h4>Keamanan dan Pengacakan</h4>
                    <div class="cbt-exam-grid">
                        <label class="cbt-exam-field">
                            Token Ujian
                            <input name="token" maxlength="20"
                                value="${escapeHTML(settings.token)}"
                                placeholder="${selectedExamId ? 'Kosongkan untuk mempertahankan token lama' : 'Contoh: ASTS26'}">
                            <small>
                                ${selectedExamId
                                    ? 'Token lama tidak dapat ditampilkan kembali karena tersimpan sebagai hash. Biarkan kolom ini kosong untuk mempertahankan token lama. Isi token baru hanya jika ingin menggantinya.'
                                    : 'Kosongkan jika ujian tidak memerlukan token. Jika diisi, peserta wajib memasukkan token ini sebelum memulai ujian.'}
                            </small>
                        </label>

                        <label class="cbt-exam-field">
                            Maksimal Pelanggaran
                            <input type="number" name="max_violations" min="1" max="10"
                                value="${escapeHTML(settings.max_violations)}">
                        </label>

                        <label class="cbt-exam-field">
                            Interval Sinkronisasi (detik)
                            <input type="number" name="heartbeat_seconds" min="5" max="120"
                                value="${escapeHTML(settings.heartbeat_seconds)}">
                        </label>
                    </div>

                    <div class="cbt-exam-switch-list">
                        ${thisSwitch('randomize_questions', 'Acak urutan soal', settings.randomize_questions)}
                        ${thisSwitch('randomize_options', 'Acak urutan pilihan jawaban', settings.randomize_options)}
                        ${thisSwitch('fullscreen_required', 'Wajib mode layar penuh', settings.fullscreen_required)}
                        ${thisSwitch('show_result_immediately', 'Tampilkan hasil langsung setelah ujian', settings.show_result_immediately)}
                    </div>
                </div>

                <div class="cbt-exam-section">
                    <h4>Status Ujian</h4>
                    <div class="cbt-exam-grid">
                        <label class="cbt-exam-field">
                            Status
                            <select name="status">
                                <option value="draft" ${settings.status === 'draft' ? 'selected' : ''}>Draft</option>
                                <option value="published" ${settings.status === 'published' ? 'selected' : ''}>Terjadwal</option>
                                <option value="active" ${settings.status === 'active' ? 'selected' : ''}>Berlangsung</option>
                                <option value="closed" ${settings.status === 'closed' ? 'selected' : ''}>Selesai</option>
                                <option value="archived" ${settings.status === 'archived' ? 'selected' : ''}>Diarsipkan</option>
                            </select>
                        </label>
                        <label class="cbt-exam-toggle">
                            <input type="checkbox" name="is_active"
                                ${settings.is_active ? 'checked' : ''}>
                            <span>Ujian aktif</span>
                        </label>
                    </div>
                </div>

                <div class="cbt-exam-form-errors" aria-live="polite"></div>

                <div class="cbt-exam-form-actions">
                    <button type="button" class="cbt-exam-cancel">Batal</button>
                    <button type="submit" class="cbt-exam-save">
                        Simpan Pengaturan
                    </button>
                </div>
            </form>
        `;

        form.querySelector('.cbt-exam-close').addEventListener('click', closeForm);
        form.querySelector('.cbt-exam-cancel').addEventListener('click', closeForm);

        const subjectSelect = form.querySelector('[name="subject_id"]');
        const mcqInput = form.querySelector('[name="max_mcq_questions"]');
        const essayInput = form.querySelector('[name="max_essay_questions"]');
        const availabilityBox = form.querySelector('.cbt-exam-question-availability');
        let latestAvailability = null;

        const renderAvailability = () => {
            if (!latestAvailability) return;
            const requestedMcq = Number(mcqInput.value || 0);
            const requestedEssay = Number(essayInput.value || 0);
            const enough = requestedMcq <= latestAvailability.mcq && requestedEssay <= latestAvailability.essay;
            availabilityBox.innerHTML = `
                <div class="${enough ? 'cbt-exam-success' : 'cbt-exam-error'}">
                    <strong>${enough ? 'Jumlah soal sesuai dengan Bank Soal.' : 'Perlu penyesuaian jumlah soal.'}</strong>
                    <p>PG tersedia: <strong>${latestAvailability.mcq}</strong> · Esai tersedia: <strong>${latestAvailability.essay}</strong></p>
                    <p>Rekomendasi maksimal: PG <strong>${latestAvailability.mcq}</strong> dan esai <strong>${latestAvailability.essay}</strong>.</p>
                    ${enough ? '' : '<p>Jumlah soal ujian tidak boleh melebihi soal aktif yang tersedia.</p>'}
                </div>
            `;
        };

        const loadAvailability = async (adjust = false) => {
            const subjectId = subjectSelect.value;
            latestAvailability = null;
            if (!subjectId) {
                availabilityBox.textContent = 'Pilih mata pelajaran untuk memeriksa ketersediaan soal aktif.';
                return;
            }
            availabilityBox.textContent = 'Memeriksa jumlah soal di Bank Soal...';
            const result = await getAdminQuestionAvailability(subjectId);
            if (!result.success || !result.data) {
                availabilityBox.textContent = result.message || 'Ketersediaan soal belum dapat diperiksa.';
                return;
            }
            latestAvailability = result.data;
            if (adjust) {
                mcqInput.value = Math.min(Number(mcqInput.value || 0), latestAvailability.mcq);
                essayInput.value = Math.min(Number(essayInput.value || 0), latestAvailability.essay);
            }
            renderAvailability();
        };

        subjectSelect.addEventListener('change', () => loadAvailability(true));
        mcqInput.addEventListener('input', renderAvailability);
        essayInput.addEventListener('input', renderAvailability);
        loadAvailability(false);

        form.querySelectorAll('input[name="class_ids"]').forEach(input => {
            input.addEventListener('change', () => {
                const selected = form.querySelectorAll('input[name="class_ids"]:checked').length;
                form.querySelector('.cbt-exam-selected-count').textContent =
                    `${selected} kelas dipilih`;
            });
        });

        form.querySelector('.cbt-exam-settings-form').addEventListener('submit', saveForm);
    };

    function thisSwitch(name, label, checked) {
        return `
            <label class="cbt-exam-switch">
                <input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>
                <span class="cbt-exam-switch-track"></span>
                <span>${label}</span>
            </label>
        `;
    }

    const openForm = exam => {
        selectedExamId = exam?.id || '';
        formSettings = exam
            ? {
                ...defaultSettings(academicPeriod),
                ...exam,
                class_ids: exam.class_ids || [],
                start_time: exam.start_time || '',
                end_time: exam.end_time || ''
            }
            : defaultSettings(academicPeriod);

        container.querySelector('.cbt-exam-form').hidden = false;
        renderForm();
        container.querySelector('.cbt-exam-form').scrollIntoView({
            behavior: 'smooth',
            block: 'start'
        });
    };

    const closeForm = () => {
        const form = container.querySelector('.cbt-exam-form');
        if (form) form.hidden = true;
    };

    async function saveForm(event) {
        event.preventDefault();
        if (saving) return;

        const form = event.currentTarget;
        const data = new FormData(form);

        const selectedClasses = [...form.querySelectorAll(
            'input[name="class_ids"]:checked'
        )].map(input => input.value);

        const settings = {
            title: String(data.get('title') || '').trim(),
            description: String(data.get('description') || '').trim(),
            academic_year: String(data.get('academic_year') || '').trim(),
            semester: String(data.get('semester') || '').trim(),
            subject_id: data.get('subject_id'),
            class_ids: selectedClasses,
            start_time: data.get('start_time')
                ? new Date(data.get('start_time')).toISOString()
                : '',
            end_time: data.get('end_time')
                ? new Date(data.get('end_time')).toISOString()
                : '',
            duration_minutes: Number(data.get('duration_minutes')),
            max_mcq_questions: Number(data.get('max_mcq_questions') || 0),
            max_essay_questions: Number(data.get('max_essay_questions') || 0),
            token: String(data.get('token') || '').trim(),
            max_violations: Number(data.get('max_violations')),
            heartbeat_seconds: Number(data.get('heartbeat_seconds')),
            randomize_questions: data.has('randomize_questions'),
            randomize_options: data.has('randomize_options'),
            fullscreen_required: data.has('fullscreen_required'),
            show_result_immediately: data.has('show_result_immediately'),
            status: data.get('status'),
            is_active: data.has('is_active')
        };

        const errors = validateSettings(settings);
        const errorBox = form.querySelector('.cbt-exam-form-errors');

        if (settings.subject_id) {
            const availabilityResult = await getAdminQuestionAvailability(settings.subject_id);
            if (!availabilityResult.success || !availabilityResult.data) {
                errorBox.innerHTML = '<div class="cbt-exam-error">Jumlah soal di Bank Soal belum dapat diverifikasi. Coba lagi sebelum menyimpan.</div>';
                return;
            }
            const available = availabilityResult.data;
            if (settings.max_mcq_questions > available.mcq || settings.max_essay_questions > available.essay) {
                errorBox.innerHTML = `<div class="cbt-exam-error"><strong>Jumlah soal melebihi Bank Soal.</strong><p>Tersedia: PG ${available.mcq} dan esai ${available.essay}. Sesuaikan jumlah soal sebelum menyimpan.</p></div>`;
                return;
            }
        }

        if (errors.length) {
            errorBox.innerHTML = `
                <div class="cbt-exam-error">
                    <strong>Periksa kembali pengaturan:</strong>
                    <ul>${errors.map(error => `<li>${escapeHTML(error)}</li>`).join('')}</ul>
                </div>
            `;
            return;
        }

        const subject = subjects.find(item =>
            String(item.id) === String(settings.subject_id)
        );

        settings.subject_name = subject?.name || '';

        saving = true;
        const saveButton = form.querySelector('.cbt-exam-save');
        saveButton.disabled = true;
        saveButton.textContent = 'Menyimpan...';

        try {
            let result;

            if (selectedExamId) {
                if (typeof onUpdate !== 'function') {
                    throw new Error('Fungsi update ujian belum dihubungkan.');
                }
                result = await onUpdate(selectedExamId, settings);
            } else {
                if (typeof onAdd !== 'function') {
                    throw new Error('Fungsi pembuatan ujian belum dihubungkan.');
                }
                result = await onAdd(settings);
            }

            if (result === false || result?.success === false) {
                throw new Error(result?.message || 'Pengaturan ujian gagal disimpan.');
            }

            errorBox.innerHTML = `
                <div class="cbt-exam-success">
                    Pengaturan berhasil dikirim untuk disimpan.
                </div>
            `;

            if (typeof onRefresh === 'function') {
                const refreshed = await onRefresh();
                if (Array.isArray(refreshed)) {
                    examList = refreshed;
                }
            }

            closeForm();
            renderList();
        } catch (error) {
            errorBox.innerHTML = `
                <div class="cbt-exam-error">${escapeHTML(error.message || 'Terjadi kesalahan.')}</div>
            `;
        } finally {
            saving = false;
            saveButton.disabled = false;
            saveButton.textContent = 'Simpan Pengaturan';
        }
    }

    container.innerHTML = `
        <section class="cbt-exam-settings">
            <div class="cbt-exam-page-header">
                <div>
                    <span class="cbt-exam-eyebrow">ADMINISTRATOR</span>
                    <h2>Pengaturan Ujian</h2>
                    <p>Kelola jadwal, peserta, token, durasi, dan keamanan ujian ASTS.</p>
                </div>
                <div class="cbt-exam-header-actions">
                    <button type="button" class="cbt-exam-back">Kembali</button>
                    <button type="button" class="cbt-exam-add">+ Buat Ujian</button>
                </div>
            </div>

            <div class="cbt-exam-info-banner">
                <strong>Informasi:</strong>
                Pengaturan di halaman ini merupakan konfigurasi administratif.
                Server tetap wajib memvalidasi jadwal, token, kelas, durasi, dan status ujian
                sebelum peserta dapat memulai ujian.
            </div>

            <div class="cbt-exam-list-header">
                <h3>Daftar Ujian</h3>
                <button type="button" class="cbt-exam-refresh">Muat Ulang</button>
            </div>

            <div class="cbt-exam-list">
                ${loading ? 'Memuat data ujian...' : ''}
            </div>

            <div class="cbt-exam-form" hidden></div>
        </section>
    `;

    container.querySelector('.cbt-exam-add').addEventListener('click', () => openForm());
    container.querySelector('.cbt-exam-back').addEventListener('click', () => {
        if (typeof onBack === 'function') onBack();
    });

    container.querySelector('.cbt-exam-refresh').addEventListener('click', async () => {
        if (typeof onRefresh !== 'function') return;
        const result = await onRefresh();
        if (Array.isArray(result)) examList = result;
        renderList();
    });

    container.querySelector('.cbt-exam-list').addEventListener('click', async event => {
        const button = event.target.closest('button[data-action]');
        if (!button) return;

        const exam = examList.find(item =>
            String(item.id) === String(button.dataset.id)
        );

        if (!exam) return;

        if (button.dataset.action === 'edit') {
            openForm(exam);
            return;
        }

        if (button.dataset.action === 'delete') {
            const confirmed = window.confirm(
                `Hapus ujian "${exam.title}"? Pastikan belum ada sesi atau hasil ujian yang perlu dipertahankan.`
            );

            if (!confirmed) return;

            if (typeof onDelete !== 'function') {
                window.alert('Fungsi hapus ujian belum dihubungkan.');
                return;
            }

            try {
                const result = await onDelete(exam.id);
                if (result === false || result?.success === false) {
                    throw new Error(result?.message || 'Gagal menghapus ujian.');
                }

                examList = examList.filter(item => item.id !== exam.id);
                renderList();
            } catch (error) {
                window.alert(error.message || 'Gagal menghapus ujian.');
            }
        }
    });

    renderList();
};

export const destroyPengaturanUjian = target => {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container) container.innerHTML = '';
};

export default renderPengaturanUjian;
