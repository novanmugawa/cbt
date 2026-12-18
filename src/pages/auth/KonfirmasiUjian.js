
/**
 * KONFIRMASI UJIAN
 * CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Menampilkan identitas peserta dan pilihan ujian
 * sebelum peserta masuk ke halaman petunjuk ujian.
 */

/**
 * Membuat elemen HTML dengan aman.
 */
function createElement(tag, className = '', text = '') {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined && text !== null) {
        element.textContent = String(text);
    }

    return element;
}

/**
 * Mengambil nilai pertama yang tersedia.
 */
function firstValue(...values) {
    return values.find(
        value => value !== undefined &&
                 value !== null &&
                 value !== ''
    ) ?? '-';
}

/**
 * Mengambil data identitas peserta.
 */
function normalizeStudent(student = {}) {
    const profile = student.profile || student;

    return {
        name: firstValue(
            student.full_name,
            student.name,
            profile.full_name,
            profile.name
        ),

        nis: firstValue(
            student.nis,
            student.username,
            profile.username
        ),

        className: firstValue(
            student.class_name,
            student.classes?.name,
            student.class?.name,
            student.className
        ),

        major: firstValue(
            student.major,
            student.program_keahlian
        )
    };
}

/**
 * Mengambil informasi ujian.
 */
function normalizeExam(exam = {}) {
    return {
        id: exam.id,
        name: firstValue(
            exam.title,
            exam.name,
            exam.exam_name
        ),
        subject: firstValue(
            exam.subject_name,
            exam.subject?.name,
            exam.subject,
            exam.name
        ),
        duration: Number(
            exam.duration_minutes ??
            exam.duration ??
            0
        ),
        // Terima nama kolom dari respons Supabase (starts_at/ends_at)
        // sekaligus alias lama agar kompatibel dengan data sebelumnya.
        startAt: exam.starts_at || exam.start_at || exam.start_time || exam.exam_start || null,
        endAt: exam.ends_at || exam.end_at || exam.end_time || exam.exam_end || null,
        // Teruskan juga format asli agar halaman petunjuk dan exam-start
        // menerima jadwal serta kewajiban token yang sama.
        starts_at: exam.starts_at || exam.start_at || exam.start_time || exam.exam_start || null,
        ends_at: exam.ends_at || exam.end_at || exam.end_time || exam.exam_end || null,
        require_token: Boolean(exam.require_token || exam.token_required),
        token_required: Boolean(exam.require_token || exam.token_required),
        description: exam.description || exam.instructions || '',
        instructions: exam.instructions || exam.description || '',
        status: exam.status || 'available'
    };
}

/**
 * Membuat baris informasi identitas.
 */
function createInfoRow(label, value) {
    const row = createElement('div', 'exam-confirm-info-row');

    const labelElement = createElement(
        'span',
        'exam-confirm-info-label',
        label
    );

    const valueElement = createElement(
        'strong',
        'exam-confirm-info-value',
        value
    );

    row.append(labelElement, valueElement);

    return row;
}

/**
 * Memformat tanggal dan waktu.
 */
function formatExamDate(value) {
    if (!value) return 'Tidak ditentukan';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return 'Tidak ditentukan';
    }

    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short'
    }).format(date);
}

/**
 * Membuat halaman konfirmasi ujian.
 *
 * @param {HTMLElement|string} target
 * @param {Object} options
 * @returns {HTMLElement|null}
 */
export function renderKonfirmasiUjian(target, options = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Container konfirmasi ujian tidak ditemukan.');
        return null;
    }

    const {
        student = {},
        exams = [],
        onContinue = null,
        onBack = null
    } = options;

    container.replaceChildren();

    const studentData = normalizeStudent(student);

    const normalizedExams = exams
        .map(normalizeExam)
        .filter(exam => exam.id);

    const page = createElement(
        'section',
        'exam-confirm-page'
    );

    const card = createElement(
        'div',
        'exam-confirm-card'
    );

    // Header
    const header = createElement(
        'div',
        'exam-confirm-header'
    );

    const badge = createElement(
        'span',
        'exam-confirm-badge',
        'TAHAP 1 • KONFIRMASI PESERTA'
    );

    const heading = createElement(
        'h1',
        'exam-confirm-title',
        'Konfirmasi Identitas dan Ujian'
    );

    const subtitle = createElement(
        'p',
        'exam-confirm-subtitle',
        'Pastikan identitas dan mata pelajaran yang dipilih sudah benar.'
    );

    header.append(badge, heading, subtitle);

    // Identitas peserta
    const identitySection = createElement(
        'div',
        'exam-confirm-section'
    );

    const identityHeading = createElement(
        'h2',
        'exam-confirm-section-title',
        'Identitas Peserta'
    );

    const identityBox = createElement(
        'div',
        'exam-confirm-identity'
    );

    const avatar = createElement(
        'div',
        'exam-confirm-avatar',
        studentData.name !== '-'
            ? studentData.name.charAt(0).toUpperCase()
            : 'S'
    );

    const identityDetails = createElement(
        'div',
        'exam-confirm-identity-details'
    );

    identityDetails.append(
        createElement(
            'strong',
            'exam-confirm-student-name',
            studentData.name
        ),
        createElement(
            'span',
            'exam-confirm-student-class',
            studentData.className
        )
    );

    identityBox.append(avatar, identityDetails);

    const identityInfo = createElement(
        'div',
        'exam-confirm-info-list'
    );

    identityInfo.append(
        createInfoRow('NIS / Username', studentData.nis),
        createInfoRow('Kelas', studentData.className),
        createInfoRow('Program Keahlian', studentData.major)
    );

    identitySection.append(
        identityHeading,
        identityBox,
        identityInfo
    );

    // Pilihan ujian
    const examSection = createElement(
        'div',
        'exam-confirm-section'
    );

    const examHeading = createElement(
        'h2',
        'exam-confirm-section-title',
        'Pilih Mata Pelajaran'
    );

    const examLabel = createElement(
        'label',
        'exam-confirm-label',
        'Ujian yang akan diikuti'
    );

    examLabel.htmlFor = 'confirm-exam-select';

    const examSelect = document.createElement('select');

    examSelect.id = 'confirm-exam-select';
    examSelect.name = 'exam_id';
    examSelect.className = 'exam-confirm-select';
    examSelect.required = true;

    const placeholder = document.createElement('option');

    placeholder.value = '';
    placeholder.textContent = '-- Pilih mata pelajaran --';
    placeholder.disabled = true;
    placeholder.selected = true;

    examSelect.appendChild(placeholder);

    normalizedExams.forEach((exam) => {
        const option = document.createElement('option');

        option.value = String(exam.id);
        option.textContent = exam.subject === '-'
            ? exam.name
            : exam.subject;

        examSelect.appendChild(option);
    });

    const examEmpty = createElement(
        'p',
        'exam-confirm-empty',
        normalizedExams.length === 0
            ? 'Belum ada ujian yang tersedia untuk peserta ini.'
            : 'Pilih ujian sesuai jadwal yang diberikan sekolah.'
    );

    if (normalizedExams.length === 0) {
        examSelect.disabled = true;
    }

    const examDetail = createElement(
        'div',
        'exam-confirm-detail'
    );

    examDetail.hidden = true;

    const durationValue = createElement(
        'strong',
        '',
        '-'
    );

    const startValue = createElement(
        'strong',
        '',
        '-'
    );

    const endValue = createElement(
        'strong',
        '',
        '-'
    );

    const description = createElement(
        'p',
        'exam-confirm-description',
        ''
    );

    function updateExamDetail() {
        const selected = normalizedExams.find(
            exam => String(exam.id) === examSelect.value
        );

        if (!selected) {
            examDetail.hidden = true;
            return;
        }

        durationValue.textContent = selected.duration > 0
            ? `${selected.duration} menit`
            : 'Sesuai pengaturan ujian';

        startValue.textContent = formatExamDate(
            selected.startAt
        );

        endValue.textContent = formatExamDate(
            selected.endAt
        );

        description.textContent =
            selected.description || 'Tidak ada keterangan tambahan.';

        examDetail.hidden = false;
    }

    examSelect.addEventListener(
        'change',
        updateExamDetail
    );

    const detailList = createElement(
        'div',
        'exam-confirm-info-list'
    );

    detailList.append(
        createInfoRow('Durasi', ''),
        createInfoRow('Mulai', ''),
        createInfoRow('Berakhir', '')
    );

    detailList.children[0].lastElementChild.replaceWith(
        durationValue
    );

    detailList.children[1].lastElementChild.replaceWith(
        startValue
    );

    detailList.children[2].lastElementChild.replaceWith(
        endValue
    );

    examDetail.append(detailList, description);

    examSection.append(
        examHeading,
        examLabel,
        examSelect,
        examEmpty,
        examDetail
    );

    // Tata tertib
    const rulesSection = createElement(
        'div',
        'exam-confirm-rules'
    );

    const rulesHeading = createElement(
        'h2',
        'exam-confirm-section-title',
        'Perhatian dan Tata Tertib'
    );

    const rules = [
        'Pastikan nama dan kelas yang ditampilkan sudah benar.',
        'Kerjakan ujian secara mandiri dan jujur.',
        'Jangan membuka tab atau aplikasi lain selama ujian.',
        'Jangan meninggalkan ruang ujian tanpa izin pengawas.',
        'Periksa kembali jawaban sebelum mengirimkan ujian.',
        'Pastikan koneksi internet dan perangkat dalam kondisi baik.'
    ];

    const ruleList = document.createElement('ul');

    rules.forEach((rule) => {
        const item = createElement('li', '', rule);
        ruleList.appendChild(item);
    });

    rulesSection.append(rulesHeading, ruleList);

    // Persetujuan
    const agreement = createElement(
        'label',
        'exam-confirm-agreement'
    );

    const agreementCheckbox = document.createElement('input');

    agreementCheckbox.type = 'checkbox';
    agreementCheckbox.name = 'agreement';

    const agreementText = createElement(
        'span',
        '',
        'Saya menyatakan bahwa identitas di atas benar dan bersedia mengikuti seluruh tata tertib ujian.'
    );

    agreement.append(
        agreementCheckbox,
        agreementText
    );

    // Pesan validasi
    const validationMessage = createElement(
        'p',
        'exam-confirm-validation',
        ''
    );

    validationMessage.setAttribute('role', 'alert');
    validationMessage.setAttribute('aria-live', 'polite');

    // Tombol
    const actions = createElement(
        'div',
        'exam-confirm-actions'
    );

    const backButton = document.createElement('button');

    backButton.type = 'button';
    backButton.className = 'exam-confirm-back';
    backButton.textContent = 'Kembali';

    backButton.addEventListener('click', () => {
        if (typeof onBack === 'function') {
            onBack();
        }
    });

    const continueButton = document.createElement('button');

    continueButton.type = 'button';
    continueButton.className = 'exam-confirm-continue';
    continueButton.textContent = 'Lanjut ke Petunjuk Ujian →';

    continueButton.disabled = normalizedExams.length === 0;

    continueButton.addEventListener('click', async () => {
        validationMessage.textContent = '';

        if (!student || !student.id) {
            validationMessage.textContent =
                'Data peserta belum lengkap. Silakan login kembali.';
            return;
        }

        if (!examSelect.value) {
            validationMessage.textContent =
                'Silakan pilih mata pelajaran terlebih dahulu.';
            examSelect.focus();
            return;
        }

        if (!agreementCheckbox.checked) {
            validationMessage.textContent =
                'Anda harus menyetujui tata tertib ujian.';
            agreementCheckbox.focus();
            return;
        }

        const selectedExam = normalizedExams.find(
            exam => String(exam.id) === examSelect.value
        );

        if (!selectedExam) {
            validationMessage.textContent =
                'Pilihan ujian tidak valid.';
            return;
        }

        if (typeof onContinue !== 'function') {
            validationMessage.textContent =
                'Halaman petunjuk ujian belum terhubung.';
            return;
        }

        continueButton.disabled = true;
        backButton.disabled = true;
        continueButton.textContent = 'Memproses...';

        try {
            await onContinue({
                student,
                exam: selectedExam,
                agreed: true
            });
        } catch (error) {
            console.error('Konfirmasi ujian error:', error);

            validationMessage.textContent =
                error?.message ||
                'Terjadi kesalahan. Silakan coba kembali.';
        } finally {
            if (continueButton.isConnected) {
                continueButton.disabled = false;
                continueButton.textContent =
                    'Lanjut ke Petunjuk Ujian →';
            }

            if (backButton.isConnected) {
                backButton.disabled = false;
            }
        }
    });

    actions.append(backButton, continueButton);

    // Footer
    const footer = createElement(
        'div',
        'exam-confirm-footer',
        'CBT ASTS • SMK Muhammadiyah 3 Wates'
    );

    card.append(
        header,
        identitySection,
        examSection,
        rulesSection,
        agreement,
        validationMessage,
        actions,
        footer
    );

    page.appendChild(card);
    container.appendChild(page);

    return page;
}

/**
 * Menghapus halaman konfirmasi ujian.
 */
export function destroyKonfirmasiUjian(target) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container instanceof HTMLElement) {
        container.replaceChildren();
    }
}
