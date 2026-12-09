
/**
 * CBT ASTS - Halaman Hasil Ujian Peserta
 * Lokasi: src/pages/student/HasilUjian.js
 *
 * Menampilkan ringkasan hasil ujian peserta.
 * Data hasil harus berasal dari backend Supabase yang sudah
 * memvalidasi hak akses peserta.
 */

let activeResultInstance = null;

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function formatResultDate(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'long',
        timeStyle: 'short'
    }).format(date);
}

function formatScore(value) {
    if (value === null || value === undefined || value === '') {
        return '-';
    }

    const number = Number(value);

    if (!Number.isFinite(number)) return '-';

    return number.toLocaleString('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}

function normalizeResultData(data = {}) {
    const student = data.student || {};
    const exam = data.exam || {};
    const result = data.result || data;

    const totalQuestions = Number(
        result.total_questions ??
        result.question_count ??
        data.total_questions ??
        0
    );

    const answeredQuestions = Number(
        result.answered_questions ??
        result.answered_count ??
        data.answered_questions ??
        0
    );

    const correctAnswers = Number(
        result.correct_answers ??
        result.correct_count ??
        data.correct_answers ??
        0
    );

    const essayTotal = Number(
        result.essay_total ??
        result.essay_questions ??
        data.essay_total ??
        0
    );

    const essayGraded = Number(
        result.essay_graded ??
        result.graded_essays ??
        data.essay_graded ??
        0
    );

    const objectiveScore =
        result.objective_score ??
        result.mcq_score ??
        data.objective_score ??
        null;

    const essayScore =
        result.essay_score ??
        data.essay_score ??
        null;

    const maxScore =
        result.max_score ??
        data.max_score ??
        null;

    const finalScore =
        result.final_score ??
        result.total_score ??
        data.final_score ??
        null;

    const isEssayGradingComplete =
        essayTotal === 0 || essayGraded >= essayTotal;

    const statusValue = String(
        result.status ||
        data.status ||
        'submitted'
    ).toLowerCase();

    let status = 'submitted';

    if (['graded', 'completed', 'published', 'released'].includes(statusValue)) {
        status = 'graded';
    } else if (
        ['grading', 'pending_grading', 'waiting_grading'].includes(statusValue) ||
        !isEssayGradingComplete
    ) {
        status = 'grading';
    }

    return {
        student: {
            name: student.full_name || student.name || data.student_name || 'Peserta',
            nis: student.nis || student.nisn || data.nis || '-',
            className:
                student.class_name ||
                student.class?.name ||
                student.kelas ||
                data.class_name ||
                '-'
        },

        exam: {
            title:
                exam.title ||
                exam.exam_name ||
                data.exam_title ||
                'Asesmen Sumatif Tengah Semester',
            subject:
                exam.subject_name ||
                exam.subject?.name ||
                exam.mapel ||
                data.subject_name ||
                '-'
        },

        result: {
            status,
            totalQuestions,
            answeredQuestions,
            correctAnswers,
            essayTotal,
            essayGraded,
            objectiveScore,
            essayScore,
            finalScore,
            maxScore,
            startedAt:
                result.started_at ||
                data.started_at ||
                null,
            submittedAt:
                result.submitted_at ||
                result.completed_at ||
                data.submitted_at ||
                null,
            gradedAt:
                result.graded_at ||
                data.graded_at ||
                null
        }
    };
}

function getStatusInformation(status) {
    const statuses = {
        submitted: {
            label: 'Ujian Berhasil Dikumpulkan',
            description: 'Jawaban ujian telah diterima oleh sistem.',
            icon: '✓',
            className: 'submitted'
        },
        grading: {
            label: 'Menunggu Koreksi Guru',
            description: 'Sebagian jawaban esai masih dalam proses penilaian.',
            icon: '◷',
            className: 'grading'
        },
        graded: {
            label: 'Penilaian Selesai',
            description: 'Seluruh komponen penilaian telah selesai diproses.',
            icon: '✓',
            className: 'graded'
        }
    };

    return statuses[status] || statuses.submitted;
}

/**
 * Render halaman hasil ujian.
 *
 * @param {HTMLElement|string} target
 * @param {Object} options
 * @param {Object} options.data - Data hasil ujian dari backend.
 * @param {Function} options.onBack - Callback kembali ke dashboard.
 * @param {Function} options.onRefresh - Callback mengambil hasil terbaru.
 */
export function renderHasilUjian(target, {
    data = {},
    onBack = () => {},
    onRefresh = () => {}
} = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        throw new Error('Elemen tujuan halaman hasil ujian tidak ditemukan.');
    }

    destroyHasilUjian();

    const normalized = normalizeResultData(data);
    const { student, exam, result } = normalized;
    const statusInfo = getStatusInformation(result.status);

    const answeredPercentage = result.totalQuestions > 0
        ? Math.min(
            100,
            Math.round(result.answeredQuestions / result.totalQuestions * 100)
        )
        : 0;

    const isGraded = result.status === 'graded';

    const objectiveScore = result.objectiveScore;
    const essayScore = result.essayScore;
    const finalScore = result.finalScore;

    const hasEssay = result.essayTotal > 0;

    const canShowFinalScore =
        isGraded &&
        finalScore !== null &&
        finalScore !== undefined;

    container.innerHTML = `
        <section class="cbt-result-page">

            <header class="cbt-result-header">
                <div class="cbt-result-brand">
                    <span class="cbt-result-brand-icon">✓</span>
                    <span>CBT ASTS</span>
                </div>

                <button type="button" class="cbt-result-back" data-action="back">
                    ← Dashboard Peserta
                </button>
            </header>

            <div class="cbt-result-hero">
                <div class="cbt-result-hero-icon ${statusInfo.className}">
                    ${statusInfo.icon}
                </div>

                <div class="cbt-result-hero-content">
                    <span class="cbt-result-eyebrow">RINGKASAN ASESMEN</span>
                    <h1>${escapeHTML(statusInfo.label)}</h1>
                    <p>${escapeHTML(statusInfo.description)}</p>
                </div>

                <div class="cbt-result-hero-decoration">✦</div>
            </div>

            <div class="cbt-result-layout">

                <main class="cbt-result-main">

                    <section class="cbt-result-card">
                        <div class="cbt-result-card-heading">
                            <h2>Identitas Peserta</h2>
                            <span class="cbt-result-heading-icon">👤</span>
                        </div>

                        <div class="cbt-result-student">
                            <div class="cbt-result-avatar">
                                ${escapeHTML(student.name.charAt(0).toUpperCase())}
                            </div>

                            <div>
                                <strong>${escapeHTML(student.name)}</strong>
                                <span>Peserta Asesmen</span>
                            </div>
                        </div>

                        <div class="cbt-result-info-grid">
                            <div>
                                <small>NIS / NISN</small>
                                <strong>${escapeHTML(student.nis)}</strong>
                            </div>
                            <div>
                                <small>Kelas</small>
                                <strong>${escapeHTML(student.className)}</strong>
                            </div>
                            <div>
                                <small>Mata Pelajaran</small>
                                <strong>${escapeHTML(exam.subject)}</strong>
                            </div>
                            <div>
                                <small>Jenis Asesmen</small>
                                <strong>${escapeHTML(exam.title)}</strong>
                            </div>
                        </div>
                    </section>

                    <section class="cbt-result-card">
                        <div class="cbt-result-card-heading">
                            <h2>Ringkasan Pengerjaan</h2>
                            <span class="cbt-result-heading-icon">📊</span>
                        </div>

                        <div class="cbt-result-progress">
                            <div class="cbt-result-progress-label">
                                <span>Jawaban terisi</span>
                                <strong>${answeredPercentage}%</strong>
                            </div>

                            <div class="cbt-result-progress-track">
                                <div class="cbt-result-progress-fill"
                                    style="width: ${answeredPercentage}%"></div>
                            </div>
                        </div>

                        <div class="cbt-result-stat-grid">
                            <div class="cbt-result-stat">
                                <span class="cbt-result-stat-icon blue">📝</span>
                                <div>
                                    <strong>${result.totalQuestions}</strong>
                                    <small>Total soal</small>
                                </div>
                            </div>

                            <div class="cbt-result-stat">
                                <span class="cbt-result-stat-icon green">✓</span>
                                <div>
                                    <strong>${result.answeredQuestions}</strong>
                                    <small>Terjawab</small>
                                </div>
                            </div>

                            <div class="cbt-result-stat">
                                <span class="cbt-result-stat-icon orange">○</span>
                                <div>
                                    <strong>${Math.max(
                                        0,
                                        result.totalQuestions - result.answeredQuestions
                                    )}</strong>
                                    <small>Belum terjawab</small>
                                </div>
                            </div>

                            <div class="cbt-result-stat">
                                <span class="cbt-result-stat-icon purple">★</span>
                                <div>
                                    <strong>${result.correctAnswers}</strong>
                                    <small>Jawaban benar</small>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section class="cbt-result-card">
                        <div class="cbt-result-card-heading">
                            <h2>Komponen Penilaian</h2>
                            <span class="cbt-result-heading-icon">🏅</span>
                        </div>

                        <div class="cbt-result-score-row">
                            <div>
                                <strong>Soal Pilihan Ganda</strong>
                                <small>Penilaian otomatis oleh sistem</small>
                            </div>
                            <span class="cbt-result-score-value">
                                ${objectiveScore !== null ? formatScore(objectiveScore) : 'Belum tersedia'}
                            </span>
                        </div>

                        ${hasEssay ? `
                            <div class="cbt-result-score-row">
                                <div>
                                    <strong>Soal Esai</strong>
                                    <small>
                                        ${result.essayGraded} dari ${result.essayTotal}
                                        soal telah dikoreksi
                                    </small>
                                </div>
                                <span class="cbt-result-score-value">
                                    ${essayScore !== null ? formatScore(essayScore) : 'Menunggu koreksi'}
                                </span>
                            </div>
                        ` : ''}

                        <div class="cbt-result-final-score">
                            <div>
                                <strong>Nilai Akhir</strong>
                                <small>
                                    ${canShowFinalScore
                                        ? (result.maxScore !== null ? `Nilai maksimum: ${formatScore(result.maxScore)}` : 'Seluruh penilaian telah selesai')
                                        : 'Nilai akhir belum dapat ditampilkan'}
                                </small>
                            </div>

                            <span class="cbt-result-final-value">
                                ${canShowFinalScore
                                    ? formatScore(finalScore)
                                    : '—'}
                            </span>
                        </div>

                        ${!isGraded ? `
                            <div class="cbt-result-pending">
                                <span>ℹ</span>
                                <p>
                                    Nilai akhir akan ditampilkan setelah guru menyelesaikan
                                    koreksi dan hasil dipublikasikan.
                                </p>
                            </div>
                        ` : ''}
                    </section>

                    <section class="cbt-result-card">
                        <div class="cbt-result-card-heading">
                            <h2>Riwayat Ujian</h2>
                            <span class="cbt-result-heading-icon">🕒</span>
                        </div>

                        <div class="cbt-result-timeline">
                            <div class="cbt-result-timeline-item">
                                <span class="cbt-result-timeline-dot"></span>
                                <div>
                                    <strong>Ujian dimulai</strong>
                                    <small>${escapeHTML(formatResultDate(result.startedAt))}</small>
                                </div>
                            </div>

                            <div class="cbt-result-timeline-item">
                                <span class="cbt-result-timeline-dot submitted"></span>
                                <div>
                                    <strong>Jawaban dikumpulkan</strong>
                                    <small>${escapeHTML(formatResultDate(result.submittedAt))}</small>
                                </div>
                            </div>

                            ${result.gradedAt ? `
                                <div class="cbt-result-timeline-item">
                                    <span class="cbt-result-timeline-dot graded"></span>
                                    <div>
                                        <strong>Penilaian diselesaikan</strong>
                                        <small>${escapeHTML(formatResultDate(result.gradedAt))}</small>
                                    </div>
                                </div>
                            ` : ''}
                        </div>
                    </section>

                    <div class="cbt-result-actions">
                        <button type="button"
                            class="cbt-result-button cbt-result-button-secondary"
                            data-action="refresh">
                            ↻ Perbarui Hasil
                        </button>

                        <button type="button"
                            class="cbt-result-button cbt-result-button-primary"
                            data-action="print">
                            ⎙ Cetak Hasil
                        </button>
                    </div>

                    <p class="cbt-result-footer">
                        SMK Muhammadiyah 3 Wates · CBT ASTS Tahun Pelajaran 2026/2027
                    </p>
                </main>

                <aside class="cbt-result-sidebar">
                    <div class="cbt-result-sidebar-card">
                        <div class="cbt-result-sidebar-icon">🎓</div>
                        <h3>Terima Kasih!</h3>
                        <p>
                            Anda telah menyelesaikan proses asesmen.
                            Tetap semangat untuk hasil belajar yang lebih baik.
                        </p>
                    </div>

                    <div class="cbt-result-sidebar-note">
                        <strong>Informasi hasil</strong>
                        <p>
                            Nilai yang ditampilkan mengikuti hasil penilaian
                            resmi yang diproses oleh sistem dan guru.
                        </p>
                    </div>
                </aside>

            </div>
        </section>
    `;

    function handleBack() {
        onBack();
    }

    async function handleRefresh() {
        const button = container.querySelector('[data-action="refresh"]');

        if (button.disabled) return;

        button.disabled = true;
        button.textContent = 'Memperbarui...';

        try {
            await onRefresh();
        } catch (error) {
            console.error('Gagal memperbarui hasil:', error);
            button.disabled = false;
            button.textContent = '↻ Perbarui Hasil';
            throw error;
        }

        if (button.isConnected) {
            button.disabled = false;
            button.textContent = '↻ Perbarui Hasil';
        }
    }

    function handlePrint() {
        window.print();
    }

    const backButtons = container.querySelectorAll('[data-action="back"]');
    const refreshButton = container.querySelector('[data-action="refresh"]');
    const printButton = container.querySelector('[data-action="print"]');

    backButtons.forEach(button => {
        button.addEventListener('click', handleBack);
    });

    refreshButton.addEventListener('click', handleRefresh);
    printButton.addEventListener('click', handlePrint);

    const instance = {
        destroy() {
            backButtons.forEach(button => {
                button.removeEventListener('click', handleBack);
            });

            refreshButton.removeEventListener('click', handleRefresh);
            printButton.removeEventListener('click', handlePrint);

            container.innerHTML = '';
        }
    };

    activeResultInstance = instance;

    return instance;
}

export function destroyHasilUjian() {
    if (activeResultInstance) {
        activeResultInstance.destroy();
        activeResultInstance = null;
    }
}
