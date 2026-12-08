
/**
 * DAFTAR UJIAN GURU
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Props:
 * exams       : Array data ujian
 * subjects    : Array mata pelajaran
 * loading     : Boolean
 * onView      : Callback detail ujian
 * onMonitor   : Callback monitoring ujian
 * onResults   : Callback hasil ujian
 * onRefresh   : Callback refresh
 * onBack      : Callback kembali
 */

const escapeHTML = value => {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
};

const formatDate = value => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

const formatNumber = value =>
    new Intl.NumberFormat('id-ID').format(Number(value) || 0);

const examStatus = status => {
    const map = {
        draft: ['Draft', 'draft'],
        scheduled: ['Terjadwal', 'scheduled'],
        ongoing: ['Berlangsung', 'ongoing'],
        active: ['Berlangsung', 'ongoing'],
        completed: ['Selesai', 'completed'],
        published: ['Dipublikasikan', 'published'],
        cancelled: ['Dibatalkan', 'cancelled']
    };

    return map[status] || ['Tidak diketahui', 'default'];
};

export function renderDaftarUjian(target, {
    exams = [],
    subjects = [],
    loading = false,
    onView = () => {},
    onMonitor = () => {},
    onResults = () => {},
    onRefresh = () => {},
    onBack = () => {}
} = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Daftar Ujian: target tidak ditemukan.');
        return null;
    }

    let examData = Array.isArray(exams) ? [...exams] : [];
    const subjectData = Array.isArray(subjects) ? subjects : [];

    let searchText = '';
    let selectedSubject = 'all';
    let selectedStatus = 'all';

    const getFilteredExams = () => {
        return examData.filter(exam => {
            const search = searchText.toLowerCase();

            const matchesSearch =
                !search ||
                String(exam.title || exam.name || '').toLowerCase().includes(search) ||
                String(exam.subject_name || '').toLowerCase().includes(search) ||
                String(exam.class_names || exam.class_name || '').toLowerCase().includes(search);

            const matchesSubject =
                selectedSubject === 'all' ||
                String(exam.subject_id || '') === selectedSubject;

            const matchesStatus =
                selectedStatus === 'all' ||
                String(exam.status || '') === selectedStatus;

            return matchesSearch && matchesSubject && matchesStatus;
        });
    };

    const render = () => {
        const filtered = getFilteredExams();

        const total = examData.length;
        const scheduled = examData.filter(x => x.status === 'scheduled').length;
        const ongoing = examData.filter(x =>
            ['ongoing', 'active'].includes(x.status)
        ).length;
        const completed = examData.filter(x => x.status === 'completed').length;

        const subjectOptions = subjectData.map(subject => `
            <option value="${escapeHTML(subject.id)}"
                ${selectedSubject === String(subject.id) ? 'selected' : ''}>
                ${escapeHTML(subject.name)}
            </option>
        `).join('');

        const rows = filtered.length
            ? filtered.map(exam => {
                const [label, className] = examStatus(exam.status);

                return `
                    <article class="cbt-guru-exam-card">
                        <div class="cbt-guru-exam-card-top">
                            <div class="cbt-guru-exam-subject">
                                ${escapeHTML(exam.subject_name || 'Mata Pelajaran')}
                            </div>
                            <span class="cbt-guru-status ${className}">
                                ${label}
                            </span>
                        </div>

                        <h3>${escapeHTML(exam.title || exam.name || 'Ujian')}</h3>

                        <div class="cbt-guru-exam-meta">
                            <div>
                                <span>▦</span>
                                <span>${escapeHTML(exam.class_names || exam.class_name || 'Kelas belum ditentukan')}</span>
                            </div>
                            <div>
                                <span>◷</span>
                                <span>${formatDate(exam.start_time)}</span>
                            </div>
                            <div>
                                <span>◴</span>
                                <span>${formatNumber(exam.duration_minutes)} menit</span>
                            </div>
                        </div>

                        <div class="cbt-guru-exam-progress">
                            <div>
                                <span>Peserta</span>
                                <strong>
                                    ${formatNumber(exam.completed_participants || 0)}
                                    /
                                    ${formatNumber(exam.total_participants || 0)}
                                </strong>
                            </div>
                            <div class="cbt-guru-progress-track">
                                <span style="width:${Math.min(100,
                                    Number(exam.total_participants) > 0
                                        ? (Number(exam.completed_participants || 0) /
                                            Number(exam.total_participants)) * 100
                                        : 0
                                )}%"></span>
                            </div>
                        </div>

                        <div class="cbt-guru-exam-card-actions">
                            <button class="cbt-guru-exam-detail"
                                data-action="view"
                                data-id="${escapeHTML(exam.id)}">
                                Detail
                            </button>

                            <button class="cbt-guru-exam-monitor"
                                data-action="monitor"
                                data-id="${escapeHTML(exam.id)}">
                                Monitoring
                            </button>

                            <button class="cbt-guru-exam-result"
                                data-action="results"
                                data-id="${escapeHTML(exam.id)}">
                                Hasil
                            </button>
                        </div>
                    </article>
                `;
            }).join('')
            : `
                <div class="cbt-guru-exam-empty">
                    <div>▤</div>
                    <strong>Ujian tidak ditemukan</strong>
                    <span>Coba ubah kata kunci atau filter pencarian.</span>
                </div>
            `;

        container.innerHTML = `
            <section class="cbt-guru-exam-page">

                <div class="cbt-guru-exam-page-header">
                    <div>
                        <button class="cbt-guru-back-button"
                            data-action="back">
                            ← Kembali ke Dashboard
                        </button>
                        <h1>Daftar Ujian</h1>
                        <p>Kelola dan pantau ujian yang ditugaskan kepada Anda.</p>
                    </div>

                    <button class="cbt-guru-refresh-button"
                        data-action="refresh">
                        ↻ Muat Ulang
                    </button>
                </div>

                <div class="cbt-guru-exam-summary">
                    <div class="cbt-guru-exam-summary-card">
                        <span>Total Ujian</span>
                        <strong>${formatNumber(total)}</strong>
                    </div>
                    <div class="cbt-guru-exam-summary-card scheduled">
                        <span>Terjadwal</span>
                        <strong>${formatNumber(scheduled)}</strong>
                    </div>
                    <div class="cbt-guru-exam-summary-card ongoing">
                        <span>Berlangsung</span>
                        <strong>${formatNumber(ongoing)}</strong>
                    </div>
                    <div class="cbt-guru-exam-summary-card completed">
                        <span>Selesai</span>
                        <strong>${formatNumber(completed)}</strong>
                    </div>
                </div>

                <div class="cbt-guru-exam-filter">
                    <div class="cbt-guru-exam-search">
                        <span>⌕</span>
                        <input type="search"
                            id="cbt-guru-exam-search"
                            placeholder="Cari nama ujian, mapel, atau kelas..."
                            value="${escapeHTML(searchText)}">
                    </div>

                    <select id="cbt-guru-exam-subject">
                        <option value="all">Semua Mata Pelajaran</option>
                        ${subjectOptions}
                    </select>

                    <select id="cbt-guru-exam-status">
                        <option value="all">Semua Status</option>
                        <option value="draft" ${selectedStatus === 'draft' ? 'selected' : ''}>Draft</option>
                        <option value="scheduled" ${selectedStatus === 'scheduled' ? 'selected' : ''}>Terjadwal</option>
                        <option value="ongoing" ${selectedStatus === 'ongoing' ? 'selected' : ''}>Berlangsung</option>
                        <option value="completed" ${selectedStatus === 'completed' ? 'selected' : ''}>Selesai</option>
                        <option value="cancelled" ${selectedStatus === 'cancelled' ? 'selected' : ''}>Dibatalkan</option>
                    </select>
                </div>

                <div class="cbt-guru-exam-result-info">
                    Menampilkan <strong>${formatNumber(filtered.length)}</strong>
                    dari <strong>${formatNumber(total)}</strong> ujian
                </div>

                <div class="cbt-guru-exam-grid">
                    ${rows}
                </div>

                <footer class="cbt-guru-exam-footer">
                    CBT ASTS • SMK Muhammadiyah 3 Wates
                </footer>

                ${loading ? `
                    <div class="cbt-guru-exam-loading">
                        <span></span> Memuat data ujian...
                    </div>
                ` : ''}

            </section>
        `;

        bindEvents();
    };

    const bindEvents = () => {
        const search = container.querySelector('#cbt-guru-exam-search');
        const subject = container.querySelector('#cbt-guru-exam-subject');
        const status = container.querySelector('#cbt-guru-exam-status');

        search?.addEventListener('input', event => {
            const cursor = event.target.selectionStart;
            searchText = event.target.value;
            render();

            const newSearch = container.querySelector('#cbt-guru-exam-search');
            newSearch?.focus();
            newSearch?.setSelectionRange(cursor, cursor);
        });

        subject?.addEventListener('change', event => {
            selectedSubject = event.target.value;
            render();
        });

        status?.addEventListener('change', event => {
            selectedStatus = event.target.value;
            render();
        });
    };

    const clickHandler = event => {
        const button = event.target.closest('[data-action]');
        if (!button || !container.contains(button)) return;

        const id = button.dataset.id;

        switch (button.dataset.action) {
            case 'back':
                onBack();
                break;

            case 'refresh':
                onRefresh();
                break;

            case 'view':
                onView(id);
                break;

            case 'monitor':
                onMonitor(id);
                break;

            case 'results':
                onResults(id);
                break;
        }
    };

    container.addEventListener('click', clickHandler);

    render();

    return {
        update(newData = {}) {
            if (Array.isArray(newData.exams)) {
                examData = [...newData.exams];
            }

            if (Array.isArray(newData.subjects)) {
                subjectData.splice(0, subjectData.length, ...newData.subjects);
            }

            if (typeof newData.loading === 'boolean') {
                loading = newData.loading;
            }

            render();
        },

        destroy() {
            container.removeEventListener('click', clickHandler);
            container.innerHTML = '';
        }
    };
}

export function destroyDaftarUjian(target) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container) container.innerHTML = '';
}
