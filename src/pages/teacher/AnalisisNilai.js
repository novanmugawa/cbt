
/**
 * ANALISIS NILAI GURU
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Props:
 * results  : daftar hasil ujian
 * exams    : daftar ujian
 * classes  : daftar kelas
 * loading  : status loading
 * onRefresh: memuat ulang data
 * onBack   : kembali ke dashboard
 *
 * Bentuk results:
 * {
 *   id,
 *   student_name,
 *   student_nis,
 *   class_name,
 *   exam_id,
 *   exam_title,
 *   subject_name,
 *   mcq_score,
 *   essay_score,
 *   final_score,
 *   status,
 *   submitted_at
 * }
 */



const escapeHTML = value =>
    String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);

const numberFormat = value =>
    new Intl.NumberFormat('id-ID', {
        maximumFractionDigits: 2
    }).format(Number(value) || 0);

const percentage = (value, total) =>
    total > 0 ? (value / total) * 100 : 0;

const getScore = item => {
    if (item.final_score === null || item.final_score === undefined || item.final_score === '') return null;
    const score = Number(item.final_score);
    return Number.isFinite(score) ? score : null;
};

const getEssayScore = item => {
    if (item.essay_score === null || item.essay_score === undefined || item.essay_score === '') return null;
    const score = Number(item.essay_score);
    return Number.isFinite(score) ? score : null;
};

const formatOptionalScore = value => {
    if (value === null || value === undefined || value === '') return 'Belum dinilai';
    const score = Number(value);
    return Number.isFinite(score) ? numberFormat(score) : 'Belum dinilai';
};

const getGrade = score => {
    if (score === null) return '-';
    if (score >= 90) return 'A';
    if (score >= 80) return 'B';
    if (score >= 70) return 'C';
    if (score >= 60) return 'D';
    return 'E';
};

const getScoreClass = score => {
    if (score === null) return 'unavailable';
    if (score >= 75) return 'good';
    if (score >= 60) return 'medium';
    return 'low';
};

const formatDate = value => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
};

export function renderAnalisisNilai(target, {
    results = [],
    exams = [],
    classes = [],
    loading = false,
    passingGrade = 75,
    onRefresh = () => {},
    onBack = () => {}
} = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Analisis Nilai: target tidak ditemukan.');
        return null;
    }

    let resultData = Array.isArray(results) ? [...results] : [];
    let selectedExam = 'all';
    let selectedClass = 'all';
    let selectedStatus = 'all';
    let searchText = '';

    const getFiltered = () => resultData.filter(item => {
        const keyword = searchText.toLowerCase();

        const matchesSearch =
            !keyword ||
            String(item.student_name || '').toLowerCase().includes(keyword) ||
            String(item.student_nis || '').toLowerCase().includes(keyword);

        const matchesExam =
            selectedExam === 'all' ||
            String(item.exam_id || '') === selectedExam;

        const matchesClass =
            selectedClass === 'all' ||
            String(item.class_id || item.class_name || '') === selectedClass;

        const finalScore = getScore(item);
        const essayScore = getEssayScore(item);
        const matchesStatus =
            selectedStatus === 'all' ||
            (selectedStatus === 'essay_pending' && essayScore === null) ||
            (selectedStatus === 'final_pending' && finalScore === null) ||
            (selectedStatus === 'passed' && finalScore !== null && finalScore >= passingGrade) ||
            (selectedStatus === 'failed' && finalScore !== null && finalScore < passingGrade);

        return matchesSearch && matchesExam && matchesClass && matchesStatus;
    });

    const calculateStats = data => {
        const scored = data
            .map(item => getScore(item))
            .filter(score => score !== null);

        const total = data.length;
        const count = scored.length;
        const average = count
            ? scored.reduce((sum, score) => sum + score, 0) / count
            : 0;

        const highest = count ? Math.max(...scored) : 0;
        const lowest = count ? Math.min(...scored) : 0;

        const passed = scored.filter(score => score >= passingGrade).length;
        const failed = scored.filter(score => score < passingGrade).length;

        return {
            total,
            count,
            average,
            highest,
            lowest,
            passed,
            failed,
            ungraded: total - count,
            passRate: percentage(passed, count)
        };
    };

    const renderDistribution = data => {
        const scored = data
            .map(item => getScore(item))
            .filter(score => score !== null);

        const ranges = [
            { label: '0–59', min: 0, max: 59 },
            { label: '60–69', min: 60, max: 69 },
            { label: '70–79', min: 70, max: 79 },
            { label: '80–89', min: 80, max: 89 },
            { label: '90–100', min: 90, max: 100 }
        ];

        const counts = ranges.map(range =>
            scored.filter(score =>
                score >= range.min && score <= range.max
            ).length
        );

        const maxCount = Math.max(1, ...counts);

        return ranges.map((range, index) => {
            const count = counts[index];
            const width = (count / maxCount) * 100;

            return `
                <div class="cbt-analysis-bar-row">
                    <span>${range.label}</span>
                    <div class="cbt-analysis-bar-track">
                        <div class="cbt-analysis-bar-fill"
                            style="width:${width}%"></div>
                    </div>
                    <strong>${count}</strong>
                </div>
            `;
        }).join('');
    };

    const renderTable = data => {
        if (!data.length) {
            return `
                <tr>
                    <td colspan="8" class="cbt-analysis-empty-cell">
                        Tidak ada data hasil ujian.
                    </td>
                </tr>
            `;
        }

        return data.map((item, index) => {
            const score = getScore(item);
            const grade = getGrade(score);
            const scoreClass = getScoreClass(score);

            return `
                <tr>
                    <td>${index + 1}</td>
                    <td>
                        <strong>${escapeHTML(item.student_name || '-')}</strong>
                        <small>${escapeHTML(item.student_nis || '-')}</small>
                    </td>
                    <td>${escapeHTML(item.class_name || '-')}</td>
                    <td>${formatOptionalScore(item.mcq_score)}</td>
                    <td>${formatOptionalScore(item.essay_score)}</td>
                    <td>
                        <span class="cbt-analysis-score ${scoreClass}">
                            ${score === null ? 'Belum final' : numberFormat(score)}
                        </span>
                    </td>
                    <td>
                        <strong>${grade}</strong>
                    </td>
                    <td>
                        ${score === null
                            ? '<span class="cbt-analysis-status pending">Belum lengkap</span>'
                            : score >= passingGrade
                                ? '<span class="cbt-analysis-status passed">Tuntas</span>'
                                : '<span class="cbt-analysis-status failed">Belum tuntas</span>'}
                    </td>
                </tr>
            `;
        }).join('');
    };

    const render = () => {
        const filtered = getFiltered();
        const stats = calculateStats(filtered);
        const essayScores = filtered.map(getEssayScore).filter(score => score !== null);
        const essayPending = filtered.filter(item => getEssayScore(item) === null).length;
        const essayAverage = essayScores.length
            ? essayScores.reduce((sum, score) => sum + score, 0) / essayScores.length
            : 0;
        const essayHighest = essayScores.length ? Math.max(...essayScores) : null;

        const examOptions = exams.map(exam => `
            <option value="${escapeHTML(exam.id)}"
                ${selectedExam === String(exam.id) ? 'selected' : ''}>
                ${escapeHTML(exam.title || exam.name || 'Ujian')}
            </option>
        `).join('');

        const classOptions = classes.map(item => `
            <option value="${escapeHTML(item.id || item.name)}"
                ${selectedClass === String(item.id || item.name) ? 'selected' : ''}>
                ${escapeHTML(item.name)}
            </option>
        `).join('');

        const averageWidth = Math.min(100, Math.max(0, stats.average));

        container.innerHTML = `
            <section class="cbt-analysis-page">

                <header class="cbt-analysis-header">
                    <div>
                        <button class="cbt-analysis-back"
                            data-action="back">
                            ← Kembali
                        </button>
                        <h1>Analisis Nilai Asesmen</h1>
                        <p>
                            Analisis hasil dan pencapaian peserta didik
                            SMK Muhammadiyah 3 Wates.
                        </p>
                    </div>

                    <div class="cbt-analysis-header-actions">
                        <button data-action="refresh"
                            class="cbt-analysis-refresh">
                            ↻ Muat Ulang
                        </button>
                        <button data-action="export"
                            class="cbt-analysis-export">
                            ↓ Ekspor CSV (Excel)
                        </button>
                        <button data-action="print"
                            class="cbt-analysis-print">
                            ⎙ Cetak Laporan
                        </button>
                    </div>
                </header>

                <div class="cbt-analysis-print-meta">
                    <strong>Laporan Analisis Nilai CBT ASTS</strong>
                    <span>Ujian: ${escapeHTML(exams.find(item => String(item.id) === selectedExam)?.title || exams.find(item => String(item.id) === selectedExam)?.name || 'Semua Ujian')}</span>
                    <span>Kelas: ${escapeHTML(classes.find(item => String(item.id || item.name) === selectedClass)?.name || 'Semua Kelas')}</span>
                    ${searchText ? `<span>Pencarian: ${escapeHTML(searchText)}</span>` : ''}
                    <span>Dicetak: ${escapeHTML(new Date().toLocaleString('id-ID'))}</span>
                </div>

                <div class="cbt-analysis-filters">
                    <select id="cbt-analysis-exam">
                        <option value="all">Semua Ujian</option>
                        ${examOptions}
                    </select>

                    <select id="cbt-analysis-class">
                        <option value="all">Semua Kelas</option>
                        ${classOptions}
                    </select>

                    <select id="cbt-analysis-status" aria-label="Filter status nilai">
                        <option value="all" ${selectedStatus === 'all' ? 'selected' : ''}>Semua Status Nilai</option>
                        <option value="essay_pending" ${selectedStatus === 'essay_pending' ? 'selected' : ''}>Esai Belum Dinilai</option>
                        <option value="final_pending" ${selectedStatus === 'final_pending' ? 'selected' : ''}>Nilai Akhir Belum Final</option>
                        <option value="passed" ${selectedStatus === 'passed' ? 'selected' : ''}>Tuntas</option>
                        <option value="failed" ${selectedStatus === 'failed' ? 'selected' : ''}>Belum Tuntas</option>
                    </select>

                    <input id="cbt-analysis-search"
                        type="search"
                        placeholder="Cari nama atau NIS peserta..."
                        value="${escapeHTML(searchText)}">

                    <div class="cbt-analysis-kktp">
                        <span>KKTP</span>
                        <strong>${numberFormat(passingGrade)}</strong>
                    </div>
                </div>

                <div class="cbt-analysis-stats">

                    <article class="cbt-analysis-stat">
                        <span>Total Peserta</span>
                        <strong>${numberFormat(stats.total)}</strong>
                        <small>Data hasil ujian</small>
                    </article>

                    <article class="cbt-analysis-stat">
                        <span>Nilai Rata-rata</span>
                        <strong>${numberFormat(stats.average)}</strong>
                        <small>Dari ${numberFormat(stats.count)} nilai final</small>
                    </article>

                    <article class="cbt-analysis-stat">
                        <span>Nilai Tertinggi</span>
                        <strong>${stats.count ? numberFormat(stats.highest) : '-'}</strong>
                        <small>Nilai maksimal</small>
                    </article>

                    <article class="cbt-analysis-stat">
                        <span>Nilai Terendah</span>
                        <strong>${stats.count ? numberFormat(stats.lowest) : '-'}</strong>
                        <small>Nilai minimal</small>
                    </article>

                </div>

                <section class="cbt-analysis-panel cbt-analysis-essay-summary">
                    <div class="cbt-analysis-panel-heading">
                        <div>
                            <h2>Rekap Hasil Esai</h2>
                            <p>Ringkasan nilai esai berdasarkan filter ujian dan kelas yang dipilih.</p>
                        </div>
                    </div>
                    <div class="cbt-analysis-stats">
                        <article class="cbt-analysis-stat">
                            <span>Esai Sudah Dinilai</span>
                            <strong>${numberFormat(essayScores.length)}</strong>
                            <small>Peserta dengan nilai esai</small>
                        </article>
                        <article class="cbt-analysis-stat">
                            <span>Esai Belum Dinilai</span>
                            <strong>${numberFormat(essayPending)}</strong>
                            <small>Nilai esai belum tersedia</small>
                        </article>
                        <article class="cbt-analysis-stat">
                            <span>Rata-rata Nilai Esai</span>
                            <strong>${essayScores.length ? numberFormat(essayAverage) : '-'}</strong>
                            <small>Dari ${numberFormat(essayScores.length)} nilai</small>
                        </article>
                        <article class="cbt-analysis-stat">
                            <span>Nilai Esai Tertinggi</span>
                            <strong>${essayHighest === null ? '-' : numberFormat(essayHighest)}</strong>
                            <small>Dalam data terfilter</small>
                        </article>
                    </div>
                </section>

                <div class="cbt-analysis-main-grid">

                    <section class="cbt-analysis-panel">
                        <div class="cbt-analysis-panel-heading">
                            <div>
                                <h2>Ketuntasan Peserta</h2>
                                <p>Perbandingan berdasarkan KKTP ${numberFormat(passingGrade)}</p>
                            </div>
                        </div>

                        <div class="cbt-analysis-pass-rate">
                            <div class="cbt-analysis-rate-circle"
                                style="--rate:${stats.passRate}%">
                                <div>
                                    <strong>${numberFormat(stats.passRate)}%</strong>
                                    <span>Tuntas</span>
                                </div>
                            </div>

                            <div class="cbt-analysis-pass-details">
                                <div>
                                    <span class="cbt-analysis-dot passed"></span>
                                    <span>Tuntas</span>
                                    <strong>${stats.passed}</strong>
                                </div>
                                <div>
                                    <span class="cbt-analysis-dot failed"></span>
                                    <span>Belum Tuntas</span>
                                    <strong>${stats.failed}</strong>
                                </div>
                                <div>
                                    <span class="cbt-analysis-dot pending"></span>
                                    <span>Belum Final</span>
                                    <strong>${stats.ungraded}</strong>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section class="cbt-analysis-panel">
                        <div class="cbt-analysis-panel-heading">
                            <div>
                                <h2>Distribusi Nilai</h2>
                                <p>Pengelompokan nilai peserta</p>
                            </div>
                        </div>

                        <div class="cbt-analysis-distribution">
                            ${renderDistribution(filtered)}
                        </div>
                    </section>

                </div>

                <section class="cbt-analysis-panel cbt-analysis-average-panel">
                    <div class="cbt-analysis-panel-heading">
                        <div>
                            <h2>Pencapaian Nilai Rata-rata</h2>
                            <p>Persentase rata-rata terhadap skala 100</p>
                        </div>
                        <strong>${numberFormat(stats.average)} / 100</strong>
                    </div>

                    <div class="cbt-analysis-average-track">
                        <div style="width:${averageWidth}%"></div>
                    </div>
                </section>

                <section class="cbt-analysis-panel cbt-analysis-table-panel">
                    <div class="cbt-analysis-panel-heading">
                        <div>
                            <h2>Rekap Nilai Peserta</h2>
                            <p>
                                Menampilkan ${filtered.length}
                                peserta berdasarkan filter aktif.
                            </p>
                        </div>
                    </div>

                    <div class="cbt-analysis-table-wrap">
                        <table class="cbt-analysis-table">
                            <thead>
                                <tr>
                                    <th>No.</th>
                                    <th>Nama Peserta</th>
                                    <th>Kelas</th>
                                    <th>Pilihan Ganda</th>
                                    <th>Esai</th>
                                    <th>Nilai Akhir</th>
                                    <th>Predikat</th>
                                    <th>Ketuntasan</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${renderTable(filtered)}
                            </tbody>
                        </table>
                    </div>
                </section>

                <footer class="cbt-analysis-footer">
                    CBT ASTS • SMK Muhammadiyah 3 Wates • Tahun Pelajaran 2026/2027
                </footer>

                ${loading ? `
                    <div class="cbt-analysis-loading">
                        <span></span> Memuat analisis nilai...
                    </div>
                ` : ''}

            </section>
        `;

        bindInputs();
    };

    const bindInputs = () => {
        const exam = container.querySelector('#cbt-analysis-exam');
        const classSelect = container.querySelector('#cbt-analysis-class');
        const statusSelect = container.querySelector('#cbt-analysis-status');
        const search = container.querySelector('#cbt-analysis-search');

        exam?.addEventListener('change', event => {
            selectedExam = event.target.value;
            render();
        });

        classSelect?.addEventListener('change', event => {
            selectedClass = event.target.value;
            render();
        });

        statusSelect?.addEventListener('change', event => {
            selectedStatus = event.target.value;
            render();
        });

        search?.addEventListener('input', event => {
            searchText = event.target.value;
            render();

            const newSearch = container.querySelector('#cbt-analysis-search');
            newSearch?.focus();
            newSearch?.setSelectionRange(
                searchText.length,
                searchText.length
            );
        });
    };

    const exportExcel = () => {
        const filtered = getFiltered();

        if (!filtered.length) {
            alert('Tidak ada data untuk diekspor.');
            return;
        }

        const rows = filtered.map((item, index) => {
            const score = getScore(item);

            return {
                'No': index + 1,
                'Nama Peserta': item.student_name || '',
                'NIS': item.student_nis || '',
                'Kelas': item.class_name || '',
                'Ujian': item.exam_title || '',
                'Mata Pelajaran': item.subject_name || '',
                'Poin Pilihan Ganda': item.mcq_score ?? '',
                'Poin Esai': item.essay_score ?? '',
                'Total Poin': item.total_score ?? '',
                'Poin Maksimal': item.max_score ?? '',
                'Nilai Akhir (0-100)': score ?? '',
                'Predikat': getGrade(score),
                'Status': score === null
                    ? 'Belum Final'
                    : score >= passingGrade
                        ? 'Tuntas'
                        : 'Belum Tuntas',
                'Tanggal Pengumpulan': formatDate(item.submitted_at)
            };
        });

        const headers = Object.keys(rows[0]);
        const csvCell = value => {
            let text = String(value ?? '');
            // Cegah formula injection ketika CSV dibuka menggunakan aplikasi spreadsheet.
            if (/^[=+@]/.test(text) || /^-/.test(text)) text = "'" + text;
            return /[",\r\n]/.test(text)
                ? '"' + text.replace(/"/g, '""') + '"'
                : text;
        };
        const csv = [headers, ...rows.map(row => headers.map(header => row[header]))]
            .map(row => row.map(csvCell).join(','))
            .join('\r\n');
        const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Rekap-Nilai-CBT-ASTS-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const clickHandler = event => {
        const button = event.target.closest('[data-action]');
        if (!button || !container.contains(button)) return;

        switch (button.dataset.action) {
            case 'back':
                onBack();
                break;

            case 'refresh':
                onRefresh();
                break;

            case 'export':
                exportExcel();
                break;

            case 'print': {
                // Cegah beberapa instance listener memanggil dialog cetak untuk klik yang sama.
                if (event.__cbtPrintHandled) break;
                event.__cbtPrintHandled = true;
                const cleanup = () => document.body.classList.remove('cbt-analysis-print-mode');
                document.body.classList.add('cbt-analysis-print-mode');
                window.addEventListener('afterprint', cleanup, { once: true });
                window.print();
                break;
            }
        }
    };

    container.addEventListener('click', clickHandler);

    render();

    return {
        update(newData = {}) {
            if (Array.isArray(newData.results)) {
                resultData = [...newData.results];
            }

            if (Array.isArray(newData.exams)) {
                exams = newData.exams;
            }

            if (Array.isArray(newData.classes)) {
                classes = newData.classes;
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

export function destroyAnalisisNilai(target) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container) container.innerHTML = '';
}
