
let pageCleanup = null;

function escapeHTML(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

function formatDuration(value) {
    const minutes = Number(value);
    return Number.isFinite(minutes) && minutes > 0
        ? `${minutes} menit`
        : 'Tidak ditentukan';
}

function formatDateTime(value) {
    if (!value) return 'Tidak ditentukan';

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Tidak ditentukan';

    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(date);
}

function getExamName(exam = {}) {
    return exam.title || exam.exam_name || exam.name || 'Ujian ASTS';
}

function getSubject(exam = {}) {
    return exam.subject_name ||
        exam.subject?.name ||
        exam.subjects?.name ||
        exam.subject ||
        'Mata Pelajaran';
}

function getStudentName(student = {}) {
    return student.full_name ||
        student.name ||
        student.nama ||
        student.profile?.full_name ||
        'Peserta';
}

function getStudentNumber(student = {}) {
    return student.nis || student.nisn ||
        student.student_number || '-';
}

function getClassName(student = {}) {
    return student.class_name ||
        student.classes?.name ||
        student.class?.name ||
        student.class ||
        '-';
}

function getRules() {
    return [
        {
            number: '01',
            title: 'Persiapkan Perangkat',
            description: 'Gunakan laptop, komputer, atau HP Android dengan baterai cukup dan browser yang direkomendasikan.'
        },
        {
            number: '02',
            title: 'Pastikan Koneksi Internet',
            description: 'Gunakan koneksi internet yang stabil selama ujian berlangsung. Jangan menutup halaman ujian.'
        },
        {
            number: '03',
            title: 'Kerjakan Secara Mandiri',
            description: 'Peserta wajib mengerjakan soal sendiri tanpa bantuan orang lain atau membuka sumber jawaban yang tidak diizinkan.'
        },
        {
            number: '04',
            title: 'Jangan Berpindah Aplikasi',
            description: 'Hindari berpindah tab, membuka aplikasi lain, atau meninggalkan halaman ujian. Aktivitas tertentu dapat tercatat sebagai pelanggaran.'
        },
        {
            number: '05',
            title: 'Perhatikan Waktu',
            description: 'Waktu ujian berjalan setelah sesi ujian berhasil dimulai. Selesaikan dan kirim jawaban sebelum batas waktu.'
        },
        {
            number: '06',
            title: 'Periksa Sebelum Mengirim',
            description: 'Periksa kembali jawaban sebelum menekan tombol selesai. Pengiriman jawaban akhir harus dikonfirmasi.'
        }
    ];
}

function renderRules() {
    return getRules().map((rule) => `
        <div class="exam-instruction-rule">
            <div class="exam-rule-number">${rule.number}</div>
            <div class="exam-rule-content">
                <h4>${escapeHTML(rule.title)}</h4>
                <p>${escapeHTML(rule.description)}</p>
            </div>
        </div>
    `).join('');
}

/**
 * Menampilkan halaman petunjuk ujian.
 *
 * @param {HTMLElement} target Elemen tujuan.
 * @param {Object} options
 * @param {Object} options.student Data peserta.
 * @param {Object} options.exam Data ujian.
 * @param {Function} options.onContinue Callback ketika peserta siap.
 * @param {Function} options.onBack Callback kembali ke dashboard.
 */
export function renderPetunjukUjian(
    target,
    {
        student = {},
        exam = {},
        onContinue = () => {},
        onBack = () => {}
    } = {}
) {
    if (!target) {
        throw new Error('Elemen halaman petunjuk tidak ditemukan.');
    }

    if (!exam.id) {
        throw new Error('Data ujian tidak valid.');
    }

    destroyPetunjukUjian();

    const studentName = escapeHTML(getStudentName(student));
    const studentNumber = escapeHTML(getStudentNumber(student));
    const className = escapeHTML(getClassName(student));

    const examName = escapeHTML(getExamName(exam));
    const subject = escapeHTML(getSubject(exam));

    const duration = escapeHTML(
        formatDuration(
            exam.duration_minutes ??
            exam.duration ??
            exam.duration_minute
        )
    );

    const startTime = escapeHTML(
        formatDateTime(exam.start_at || exam.start_time || exam.exam_start)
    );

    const endTime = escapeHTML(
        formatDateTime(exam.end_at || exam.end_time || exam.exam_end)
    );

    const questionCount = Number(
        exam.question_count ?? exam.total_questions
    );

    const totalQuestions = Number.isFinite(questionCount) &&
        questionCount > 0
        ? questionCount
        : null;

    const tokenRequired = Boolean(exam.requires_token || exam.token_required);

    target.innerHTML = `
        <section class="exam-instruction-page">

            <div class="exam-instruction-topbar">
                <button
                    type="button"
                    id="instruction-back"
                    class="instruction-back-button"
                >
                    <span aria-hidden="true">←</span>
                    Kembali ke Dashboard
                </button>

                <div class="instruction-page-label">
                    ASESMEN SUMATIF TENGAH SEMESTER
                </div>
            </div>

            <div class="exam-instruction-header">
                <div class="instruction-header-content">
                    <span class="instruction-header-badge">
                        PERSIAPAN UJIAN
                    </span>
                    <h1>Petunjuk dan Tata Tertib Ujian</h1>
                    <p>
                        Bacalah seluruh petunjuk berikut dengan teliti
                        sebelum memulai pengerjaan soal.
                    </p>
                </div>
                <div class="instruction-header-icon" aria-hidden="true">
                    <span>✓</span>
                </div>
            </div>

            <div class="exam-instruction-layout">

                <div class="instruction-main-column">

                    <div class="instruction-card">
                        <div class="instruction-card-heading">
                            <div class="instruction-heading-icon">▤</div>
                            <div>
                                <h2>Informasi Ujian</h2>
                                <p>Rincian asesmen yang akan Anda kerjakan</p>
                            </div>
                        </div>

                        <div class="instruction-exam-title">
                            <span>MATA PELAJARAN</span>
                            <h3>${subject}</h3>
                            <p>${examName}</p>
                        </div>

                        <div class="instruction-exam-grid">
                            <div class="instruction-exam-item">
                                <span>Durasi Ujian</span>
                                <strong>${duration}</strong>
                            </div>
                            <div class="instruction-exam-item">
                                <span>Jumlah Soal</span>
                                <strong>
                                    ${totalQuestions ?? 'Sesuai paket ujian'}
                                </strong>
                            </div>
                            <div class="instruction-exam-item">
                                <span>Mulai Ujian</span>
                                <strong>${startTime}</strong>
                            </div>
                            <div class="instruction-exam-item">
                                <span>Batas Akhir</span>
                                <strong>${endTime}</strong>
                            </div>
                        </div>
                    </div>

                    <div class="instruction-card">
                        <div class="instruction-card-heading">
                            <div class="instruction-heading-icon">☷</div>
                            <div>
                                <h2>Tata Tertib Peserta</h2>
                                <p>Ketentuan yang wajib dipatuhi selama ujian</p>
                            </div>
                        </div>

                        <div class="exam-instruction-rules">
                            ${renderRules()}
                        </div>
                    </div>

                    <div class="instruction-card">
                        <div class="instruction-card-heading">
                            <div class="instruction-heading-icon">⌘</div>
                            <div>
                                <h2>Persiapan Perangkat</h2>
                                <p>Pastikan perangkat Anda siap digunakan</p>
                            </div>
                        </div>

                        <div class="instruction-device-list">
                            <div class="instruction-device-item">
                                <span class="device-check">✓</span>
                                <span>Perangkat dapat digunakan dengan baik</span>
                            </div>
                            <div class="instruction-device-item">
                                <span class="device-check">✓</span>
                                <span>Browser sudah diperbarui</span>
                            </div>
                            <div class="instruction-device-item">
                                <span class="device-check">✓</span>
                                <span>Koneksi internet stabil</span>
                            </div>
                            <div class="instruction-device-item">
                                <span class="device-check">✓</span>
                                <span>Baterai atau sumber listrik mencukupi</span>
                            </div>
                        </div>
                    </div>

                </div>

                <aside class="instruction-side-column">

                    <div class="instruction-card instruction-participant-card">
                        <div class="instruction-card-heading">
                            <div class="instruction-heading-icon">♙</div>
                            <div>
                                <h2>Identitas Peserta</h2>
                                <p>Periksa data diri Anda</p>
                            </div>
                        </div>

                        <div class="instruction-participant-avatar">
                            ${escapeHTML(
                                getStudentName(student).trim().charAt(0).toUpperCase() || 'P'
                            )}
                        </div>

                        <div class="instruction-participant-name">
                            ${studentName}
                        </div>

                        <div class="instruction-participant-data">
                            <div>
                                <span>NIS/NISN</span>
                                <strong>${studentNumber}</strong>
                            </div>
                            <div>
                                <span>Kelas</span>
                                <strong>${className}</strong>
                            </div>
                        </div>
                    </div>

                    <div class="instruction-card instruction-important-card">
                        <div class="instruction-important-title">
                            <span>!</span>
                            Perhatian
                        </div>
                        <p>
                            Setelah tombol mulai ditekan, sistem akan meminta
                            backend memvalidasi jadwal, penugasan, dan token
                            ujian jika diwajibkan. Waktu ujian dimulai setelah
                            sesi berhasil dibuat oleh server.
                        </p>
                        ${
                            tokenRequired
                                ? '<div class="instruction-token-note">Ujian ini memerlukan token. Siapkan token dari petugas.</div>'
                                : ''
                        }
                    </div>

                    <div class="instruction-card instruction-agreement-card">
                        <label class="instruction-agreement-label">
                            <input
                                type="checkbox"
                                id="instruction-agreement"
                            >
                            <span>
                                Saya telah membaca dan memahami seluruh
                                petunjuk serta bersedia mematuhi tata tertib
                                pelaksanaan ujian.
                            </span>
                        </label>

                        <button
                            type="button"
                            id="instruction-start-button"
                            class="instruction-start-button"
                            disabled
                        >
                            <span>Mulai Ujian</span>
                            <span aria-hidden="true">→</span>
                        </button>

                        <p class="instruction-start-caption">
                            Tombol aktif setelah Anda menyetujui tata tertib.
                        </p>
                    </div>

                </aside>

            </div>
        </section>
    `;

    const agreement = target.querySelector('#instruction-agreement');
    const startButton = target.querySelector('#instruction-start-button');
    const backButton = target.querySelector('#instruction-back');

    let isStarting = false;

    const handleAgreement = () => {
        startButton.disabled = !agreement.checked || isStarting;
    };

    const handleStart = async () => {
        if (!agreement.checked || isStarting) return;

        isStarting = true;
        startButton.disabled = true;
        startButton.innerHTML = '<span>Menyiapkan ujian...</span><span>⌛</span>';

        try {
            await onContinue({
                student,
                exam,
                agreed: true
            });
        } catch (error) {
            console.error('Gagal memulai ujian:', error);

            isStarting = false;
            startButton.disabled = !agreement.checked;
            startButton.innerHTML =
                '<span>Mulai Ujian</span><span aria-hidden="true">→</span>';
        }
    };

    const handleBack = () => {
        onBack();
    };

    agreement?.addEventListener('change', handleAgreement);
    startButton?.addEventListener('click', handleStart);
    backButton?.addEventListener('click', handleBack);

    pageCleanup = () => {
        agreement?.removeEventListener('change', handleAgreement);
        startButton?.removeEventListener('click', handleStart);
        backButton?.removeEventListener('click', handleBack);
    };

    return {
        student,
        exam,
        destroy: destroyPetunjukUjian
    };
}

export function destroyPetunjukUjian() {
    if (typeof pageCleanup === 'function') {
        pageCleanup();
        pageCleanup = null;
    }
}
