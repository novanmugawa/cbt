


let currentTarget = null;
let currentOptions = {};
let currentViolations = [];
let currentFilters = {
    search: '',
    type: 'all',
    severity: 'all'
};

const VIOLATION_TYPES = {
    tab_switch: 'Berpindah Tab',
    window_blur: 'Keluar dari Jendela Ujian',
    visibility_change: 'Halaman Tidak Aktif',
    fullscreen_exit: 'Keluar dari Fullscreen',
    copy_attempt: 'Percobaan Menyalin',
    paste_attempt: 'Percobaan Menempel',
    right_click: 'Klik Kanan',
    multiple_attempt: 'Percobaan Berulang',
    disconnected: 'Koneksi Terputus',
    other: 'Pelanggaran Lainnya'
};

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

function formatDate(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
    });
}

function formatTime(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

function getViolationType(type) {
    return VIOLATION_TYPES[type] || String(type || 'Pelanggaran Lainnya')
        .replaceAll('_', ' ');
}

function getSeverity(item) {
    if (item.severity) return String(item.severity).toLowerCase();

    const count = Number(item.incident_count || item.violation_count || 1);

    if (count >= 3) return 'high';
    if (count >= 2) return 'medium';

    return 'low';
}

function getSeverityLabel(severity) {
    const labels = {
        low: 'Ringan',
        medium: 'Sedang',
        high: 'Berat'
    };

    return labels[severity] || 'Ringan';
}

function getSeverityClass(severity) {
    return `cbt-violation-severity-${severity}`;
}

function getFilteredViolations() {
    const search = currentFilters.search.trim().toLowerCase();

    return currentViolations.filter(item => {
        const student = String(item.student_name || '').toLowerCase();
        const nis = String(item.student_nis || item.nis || '').toLowerCase();
        const className = String(item.class_name || '').toLowerCase();
        const exam = String(item.exam_title || '').toLowerCase();
        const description = String(item.description || '').toLowerCase();

        const matchesSearch = !search ||
            student.includes(search) ||
            nis.includes(search) ||
            className.includes(search) ||
            exam.includes(search) ||
            description.includes(search);

        const matchesType =
            currentFilters.type === 'all' ||
            item.violation_type === currentFilters.type;

        const matchesSeverity =
            currentFilters.severity === 'all' ||
            getSeverity(item) === currentFilters.severity;

        return matchesSearch && matchesType && matchesSeverity;
    });
}

function getSummary() {
    return {
        total: currentViolations.length,
        low: currentViolations.filter(item => getSeverity(item) === 'low').length,
        medium: currentViolations.filter(item => getSeverity(item) === 'medium').length,
        high: currentViolations.filter(item => getSeverity(item) === 'high').length,
        participants: new Set(
            currentViolations.map(item => item.student_id).filter(Boolean)
        ).size
    };
}

function renderSummary() {
    const summary = getSummary();

    return `
        <section class="cbt-violation-summary">
            <article class="cbt-violation-summary-card">
                <div class="cbt-violation-summary-icon total">▤</div>
                <div>
                    <span>Total Pelanggaran</span>
                    <strong>${summary.total}</strong>
                </div>
            </article>

            <article class="cbt-violation-summary-card">
                <div class="cbt-violation-summary-icon low">✓</div>
                <div>
                    <span>Ringan</span>
                    <strong>${summary.low}</strong>
                </div>
            </article>

            <article class="cbt-violation-summary-card">
                <div class="cbt-violation-summary-icon medium">!</div>
                <div>
                    <span>Sedang</span>
                    <strong>${summary.medium}</strong>
                </div>
            </article>

            <article class="cbt-violation-summary-card">
                <div class="cbt-violation-summary-icon high">⚠</div>
                <div>
                    <span>Berat</span>
                    <strong>${summary.high}</strong>
                </div>
            </article>

            <article class="cbt-violation-summary-card">
                <div class="cbt-violation-summary-icon participants">♙</div>
                <div>
                    <span>Peserta Tercatat</span>
                    <strong>${summary.participants}</strong>
                </div>
            </article>
        </section>
    `;
}

function renderViolationRow(item, index) {
    const severity = getSeverity(item);
    const studentName = item.student_name || 'Peserta tidak diketahui';
    const studentNis = item.student_nis || item.nis || '-';

    return `
        <tr>
            <td class="cbt-violation-number">${index + 1}</td>

            <td>
                <div class="cbt-violation-student">
                    <strong>${escapeHTML(studentName)}</strong>
                    <span>NIS: ${escapeHTML(studentNis)}</span>
                </div>
            </td>

            <td>
                <strong>${escapeHTML(item.class_name || '-')}</strong>
            </td>

            <td>
                <div class="cbt-violation-exam">
                    <strong>${escapeHTML(item.exam_title || '-')}</strong>
                    <span>${escapeHTML(item.subject_name || '')}</span>
                </div>
            </td>

            <td>
                <span class="cbt-violation-type">
                    ${escapeHTML(getViolationType(item.violation_type))}
                </span>
            </td>

            <td>
                <span class="cbt-violation-severity ${getSeverityClass(severity)}">
                    ${getSeverityLabel(severity)}
                </span>
            </td>

            <td>
                <div class="cbt-violation-date">
                    <strong>${formatDate(item.created_at)}</strong>
                    <span>${formatTime(item.created_at)}</span>
                </div>
            </td>

            <td>
                <span class="cbt-violation-description"
                    title="${escapeHTML(item.description || '')}">
                    ${escapeHTML(item.description || 'Tidak ada keterangan')}
                </span>
            </td>

            <td>
                <button
                    type="button"
                    class="cbt-violation-detail-btn"
                    data-action="detail"
                    data-id="${escapeHTML(item.session_id || item.student_id || '')}">
                    Detail
                </button>
            </td>
        </tr>
    `;
}

function renderViolationCard(item) {
    const severity = getSeverity(item);

    return `
        <article class="cbt-violation-mobile-card">
            <div class="cbt-violation-mobile-top">
                <div>
                    <strong>${escapeHTML(item.student_name || 'Peserta tidak diketahui')}</strong>
                    <span>NIS: ${escapeHTML(item.student_nis || item.nis || '-')}</span>
                </div>

                <span class="cbt-violation-severity ${getSeverityClass(severity)}">
                    ${getSeverityLabel(severity)}
                </span>
            </div>

            <div class="cbt-violation-mobile-info">
                <div>
                    <span>Kelas</span>
                    <strong>${escapeHTML(item.class_name || '-')}</strong>
                </div>

                <div>
                    <span>Jenis Pelanggaran</span>
                    <strong>${escapeHTML(getViolationType(item.violation_type))}</strong>
                </div>

                <div>
                    <span>Ujian</span>
                    <strong>${escapeHTML(item.exam_title || '-')}</strong>
                </div>

                <div>
                    <span>Waktu</span>
                    <strong>${formatDate(item.created_at)} ${formatTime(item.created_at)}</strong>
                </div>
            </div>

            <p>${escapeHTML(item.description || 'Tidak ada keterangan')}</p>

            <button
                type="button"
                class="cbt-violation-detail-btn"
                data-action="detail"
                data-id="${escapeHTML(item.session_id || item.student_id || '')}">
                Lihat Detail Peserta
            </button>
        </article>
    `;
}

function renderTable() {
    const filtered = getFilteredViolations();

    if (!filtered.length) {
        return `
            <div class="cbt-violation-empty">
                <div class="cbt-violation-empty-icon">✓</div>
                <strong>Tidak ada data pelanggaran</strong>
                <span>Data tidak ditemukan atau belum ada pelanggaran tercatat.</span>
            </div>
        `;
    }

    return `
        <div class="cbt-violation-table-wrapper">
            <table class="cbt-violation-table">
                <thead>
                    <tr>
                        <th>No.</th>
                        <th>Peserta</th>
                        <th>Kelas</th>
                        <th>Ujian</th>
                        <th>Jenis</th>
                        <th>Tingkat</th>
                        <th>Waktu</th>
                        <th>Keterangan</th>
                        <th>Aksi</th>
                    </tr>
                </thead>
                <tbody>
                    ${filtered.map(renderViolationRow).join('')}
                </tbody>
            </table>
        </div>

        <div class="cbt-violation-mobile-list">
            ${filtered.map(renderViolationCard).join('')}
        </div>
    `;
}

function renderFilters() {
    const types = [...new Set(
        currentViolations.map(item => item.violation_type).filter(Boolean)
    )];

    return `
        <div class="cbt-violation-filters">
            <div class="cbt-violation-search">
                <span>⌕</span>
                <input
                    type="search"
                    id="cbt-violation-search"
                    placeholder="Cari nama, NIS, kelas, atau ujian..."
                    value="${escapeHTML(currentFilters.search)}"
                >
            </div>

            <select id="cbt-violation-type">
                <option value="all">Semua Jenis Pelanggaran</option>
                ${types.map(type => `
                    <option value="${escapeHTML(type)}"
                        ${currentFilters.type === type ? 'selected' : ''}>
                        ${escapeHTML(getViolationType(type))}
                    </option>
                `).join('')}
            </select>

            <select id="cbt-violation-severity">
                <option value="all">Semua Tingkat</option>
                <option value="low" ${currentFilters.severity === 'low' ? 'selected' : ''}>Ringan</option>
                <option value="medium" ${currentFilters.severity === 'medium' ? 'selected' : ''}>Sedang</option>
                <option value="high" ${currentFilters.severity === 'high' ? 'selected' : ''}>Berat</option>
            </select>

            <button type="button" class="cbt-violation-reset" data-action="reset">
                Reset Filter
            </button>
        </div>
    `;
}

function renderPage() {
    if (!currentTarget) return;

    const filteredCount = getFilteredViolations().length;

    currentTarget.innerHTML = `
        <div class="cbt-violation-page">
            <div class="cbt-violation-heading">
                <div>
                    <div class="cbt-violation-breadcrumb">
                        Dashboard Proktor / Riwayat Pelanggaran
                    </div>

                    <h1>Riwayat Pelanggaran</h1>

                    <p>
                        Pantau dan tinjau catatan aktivitas peserta selama ujian ASTS.
                    </p>
                </div>

                <div class="cbt-violation-heading-actions">
                    <button type="button" class="cbt-violation-secondary-btn"
                        data-action="back">
                        ← Kembali
                    </button>

                    <button type="button" class="cbt-violation-secondary-btn"
                        data-action="refresh">
                        ↻ Muat Ulang
                    </button>

                    <button type="button" class="cbt-violation-primary-btn"
                        data-action="export">
                        ↓ Ekspor CSV (Excel)
                    </button>
                </div>
            </div>

            ${renderSummary()}

            <section class="cbt-violation-panel">
                <div class="cbt-violation-panel-heading">
                    <div>
                        <h2>Daftar Pelanggaran Peserta</h2>
                        <p>
                            Menampilkan ${filteredCount} dari ${currentViolations.length} catatan.
                        </p>
                    </div>
                </div>

                ${renderFilters()}

                ${currentOptions.loading
                    ? '<div class="cbt-violation-loading">Memuat data pelanggaran...</div>'
                    : renderTable()
                }
            </section>

            <div class="cbt-violation-footer-note">
                <span>ⓘ</span>
                Catatan pelanggaran merupakan data monitoring. Keputusan tindak lanjut
                tetap dilakukan oleh petugas/pengawas berdasarkan pemeriksaan.
            </div>
        </div>
    `;

    attachEvents();
}

function attachEvents() {
    if (!currentTarget) return;

    const searchInput = currentTarget.querySelector('#cbt-violation-search');

    searchInput?.addEventListener('input', event => {
        const cursorPosition = event.target.selectionStart;
        currentFilters.search = event.target.value;

        const oldValue = event.target.value;
        renderPage();

        const newInput = currentTarget.querySelector('#cbt-violation-search');

        if (newInput) {
            newInput.focus();
            newInput.setSelectionRange(cursorPosition, cursorPosition);
            newInput.value = oldValue;
        }
    });

    currentTarget.querySelector('#cbt-violation-type')
        ?.addEventListener('change', event => {
            currentFilters.type = event.target.value;
            renderPage();
        });

    currentTarget.querySelector('#cbt-violation-severity')
        ?.addEventListener('change', event => {
            currentFilters.severity = event.target.value;
            renderPage();
        });

    currentTarget.querySelectorAll('[data-action]').forEach(button => {
        button.addEventListener('click', async () => {
            const action = button.dataset.action;

            if (action === 'back') {
                currentOptions.onBack?.();
            }

            if (action === 'refresh') {
                await currentOptions.onRefresh?.();
            }

            if (action === 'reset') {
                currentFilters = {
                    search: '',
                    type: 'all',
                    severity: 'all'
                };

                renderPage();
            }

            if (action === 'export') {
                exportViolations();
            }

            if (action === 'detail') {
                const id = button.dataset.id;

                const item = currentViolations.find(row =>
                    String(row.session_id || row.student_id || '') === String(id)
                );

                if (item) {
                    currentOptions.onDetail?.(item);
                }
            }
        });
    });
}

function exportViolations() {
    const filtered = getFilteredViolations();

    if (!filtered.length) {
        alert('Tidak ada data pelanggaran untuk diekspor.');
        return;
    }

    const rows = filtered.map((item, index) => ({
        'No': index + 1,
        'Nama Peserta': item.student_name || '',
        'NIS': item.student_nis || item.nis || '',
        'Kelas': item.class_name || '',
        'Ujian': item.exam_title || '',
        'Mata Pelajaran': item.subject_name || '',
        'Jenis Pelanggaran': getViolationType(item.violation_type),
        'Tingkat': getSeverityLabel(getSeverity(item)),
        'Keterangan': item.description || '',
        'Tanggal': formatDate(item.created_at),
        'Waktu': formatTime(item.created_at)
    }));

    const headers = Object.keys(rows[0]);
    const csvCell = value => {
        let text = String(value ?? '');
        if (/^[=+@-]/.test(text)) text = "'" + text;
        return /[",\\r\\n]/.test(text)
            ? '"' + text.replace(/"/g, '""') + '"'
            : text;
    };
    const csv = [headers, ...rows.map(row => headers.map(header => row[header]))]
        .map(row => row.map(csvCell).join(','))
        .join('\\r\\n');
    const blob = new Blob(['\\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `Riwayat-Pelanggaran-ASTS-${date}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

export function renderRiwayatPelanggaran(target, options = {}) {
    if (!target) {
        throw new Error('Target elemen RiwayatPelanggaran tidak ditemukan.');
    }

    currentTarget = target;
    currentOptions = options;
    currentViolations = Array.isArray(options.violations)
        ? [...options.violations]
        : [];

    currentFilters = {
        search: '',
        type: 'all',
        severity: 'all'
    };

    currentViolations.sort((a, b) =>
        new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    renderPage();

    return {
        update: updateRiwayatPelanggaran,
        destroy: destroyRiwayatPelanggaran
    };
}

export function updateRiwayatPelanggaran(violations = [], loading = false) {
    currentViolations = Array.isArray(violations) ? [...violations] : [];
    currentOptions.loading = loading;

    currentViolations.sort((a, b) =>
        new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    renderPage();
}

export function destroyRiwayatPelanggaran() {
    if (currentTarget) {
        currentTarget.innerHTML = '';
    }

    currentTarget = null;
    currentOptions = {};
    currentViolations = [];

    currentFilters = {
        search: '',
        type: 'all',
        severity: 'all'
    };
}
