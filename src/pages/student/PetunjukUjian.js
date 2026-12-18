
/**
 * CBT ASTS - Halaman Petunjuk Ujian
 * Lokasi: src/pages/student/PetunjukUjian.js
 *
 * Tugas:
 * - Menampilkan identitas peserta.
 * - Menampilkan informasi ujian.
 * - Menampilkan tata tertib ujian.
 * - Meminta persetujuan peserta sebelum ujian dimulai.
 *
 * Catatan:
 * File ini hanya menangani tampilan. Proses memulai sesi ujian
 * tetap harus divalidasi oleh backend Supabase Edge Function.
 */

let activeInstructionsInstance = null;

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function formatDate(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return String(value);

    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
    }).format(date);
}

function formatTime(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return String(value);

    return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(date);
}

function normalizeStudent(student = {}) {
    return {
        name: student.full_name || student.name || student.nama || 'Peserta',
        nis: student.nis || student.nisn || student.username || '-',
        className:
            student.class_name ||
            student.class?.name ||
            student.class?.class_name ||
            student.kelas ||
            '-',
        major:
            student.major ||
            student.program_keahlian ||
            student.jurusan ||
            '-'
    };
}

function normalizeExam(exam = {}) {
    return {
        id: exam.id || '',
        title:
            exam.title ||
            exam.exam_name ||
            exam.name ||
            'Ujian ASTS',
        subject:
            exam.subject_name ||
            exam.subject?.name ||
            exam.subject?.subject_name ||
            exam.mapel ||
            '-',
        duration: Number(exam.duration_minutes || exam.duration || 0),
        startAt: exam.starts_at || exam.start_at || exam.start_time || exam.exam_start || null,
        endAt: exam.ends_at || exam.end_at || exam.end_time || exam.exam_end || null,
        description: exam.description || exam.instructions || '',
        tokenRequired: Boolean(exam.require_token || exam.token_required)
    };
}

/**
 * Render halaman petunjuk ujian.
 *
 * @param {HTMLElement|string} target
 * @param {Object} options
 * @param {Object} options.student
 * @param {Object} options.exam
 * @param {Function} options.onStart
 * @param {Function} options.onBack
 */
export function renderPetunjukUjian(target, {
    student = {},
    exam = {},
    onStart = () => {},
    onBack = () => {}
} = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        throw new Error('Elemen tujuan halaman petunjuk ujian tidak ditemukan.');
    }

    destroyPetunjukUjian();

    const participant = normalizeStudent(student);
    const examination = normalizeExam(exam);

    let isStarting = false;

    const rules = [
        'Pastikan nama dan identitas peserta sudah benar sebelum memulai ujian.',
        'Kerjakan ujian secara mandiri dan jujur tanpa bantuan orang lain.',
        'Bacalah setiap soal dengan teliti sebelum memilih atau menuliskan jawaban.',
        'Gunakan tombol navigasi untuk berpindah antarsoal.',
        'Jawaban akan disimpan sementara pada perangkat melalui penyimpanan browser.',
        'Pastikan koneksi internet tetap aktif selama mengikuti ujian.',
        'Jangan menutup halaman atau memuat ulang browser selama ujian berlangsung.',
        'Jangan membuka tab atau aplikasi lain selama ujian berlangsung.',
        'Jika mengalami kendala teknis, segera hubungi pengawas ujian.',
        'Pastikan seluruh jawaban telah diperiksa sebelum menekan tombol Selesai Ujian.'
    ];

    container.innerHTML = `
        <section class="cbt-instructions-page">
            <div class="cbt-instructions-top">
                <button type="button" class="cbt-instructions-back" data-action="back">
                    <span aria-hidden="true">←</span>
                    Kembali
                </button>

                <div class="cbt-instructions-brand">
                    <span class="cbt-instructions-brand-icon">✓</span>
                    <span>CBT ASTS</span>
                </div>
            </div>

            <div class="cbt-instructions-heading">
                <div class="cbt-instructions-heading-icon">📋</div>
                <div>
                    <span class="cbt-instructions-eyebrow">PERSIAPAN ASESMEN</span>
                    <h1>Petunjuk Pengerjaan Ujian</h1>
                    <p>Mohon baca dan pahami seluruh petunjuk sebelum memulai ujian.</p>
                </div>
            </div>

            <div class="cbt-instructions-layout">
                <main class="cbt-instructions-main">

                    <section class="cbt-instructions-card">
                        <div class="cbt-instructions-card-title">
                            <span class="cbt-instructions-section-icon">👤</span>
                            <h2>Identitas Peserta</h2>
                        </div>

                        <div class="cbt-instructions-identity">
                            <div class="cbt-instructions-avatar">
                                ${escapeHTML(participant.name.charAt(0).toUpperCase())}
                            </div>

                            <div class="cbt-instructions-identity-name">
                                <strong>${escapeHTML(participant.name)}</strong>
                                <span>Peserta Asesmen</span>
                            </div>
                        </div>

                        <div class="cbt-instructions-info-grid">
                            <div class="cbt-instructions-info-item">
                                <span>NIS / NISN</span>
                                <strong>${escapeHTML(participant.nis)}</strong>
                            </div>
                            <div class="cbt-instructions-info-item">
                                <span>Kelas</span>
                                <strong>${escapeHTML(participant.className)}</strong>
                            </div>
                            <div class="cbt-instructions-info-item">
                                <span>Program Keahlian</span>
                                <strong>${escapeHTML(participant.major)}</strong>
                            </div>
                        </div>
                    </section>

                    <section class="cbt-instructions-card">
                        <div class="cbt-instructions-card-title">
                            <span class="cbt-instructions-section-icon">📝</span>
                            <h2>Informasi Ujian</h2>
                        </div>

                        <div class="cbt-instructions-exam-title">
                            <span class="cbt-instructions-exam-label">MATA PELAJARAN</span>
                            <h3>${escapeHTML(examination.subject)}</h3>
                            <p>${escapeHTML(examination.title)}</p>
                        </div>

                        <div class="cbt-instructions-exam-grid">
                            <div class="cbt-instructions-exam-item">
                                <span>⏱</span>
                                <div>
                                    <small>Durasi Ujian</small>
                                    <strong>${examination.duration > 0
                                        ? `${examination.duration} Menit`
                                        : 'Sesuai pengaturan'}</strong>
                                </div>
                            </div>

                            <div class="cbt-instructions-exam-item">
                                <span>📅</span>
                                <div>
                                    <small>Tanggal</small>
                                    <strong>${escapeHTML(formatDate(examination.startAt))}</strong>
                                </div>
                            </div>

                            <div class="cbt-instructions-exam-item">
                                <span>🕘</span>
                                <div>
                                    <small>Waktu Mulai</small>
                                    <strong>${escapeHTML(formatTime(examination.startAt))}</strong>
                                </div>
                            </div>

                            <div class="cbt-instructions-exam-item">
                                <span>🏁</span>
                                <div>
                                    <small>Batas Waktu</small>
                                    <strong>${escapeHTML(formatTime(examination.endAt))}</strong>
                                </div>
                            </div>
                        </div>

                        ${examination.description ? `
                            <div class="cbt-instructions-description">
                                ${escapeHTML(examination.description)}
                            </div>
                        ` : ''}

                        ${examination.tokenRequired ? `
                            <div class="cbt-instructions-token-notice">
                                <label for="cbt-exam-token"><span>🔐</span> Token Ujian</label>
                                <input
                                    type="password"
                                    id="cbt-exam-token"
                                    class="cbt-instructions-token-input"
                                    autocomplete="off"
                                    maxlength="100"
                                    placeholder="Masukkan token dari pengawas"
                                    required>
                                <small>Token diperlukan untuk memulai ujian ini.</small>
                            </div>
                        ` : ''}
                    </section>

                    <section class="cbt-instructions-card">
                        <div class="cbt-instructions-card-title">
                            <span class="cbt-instructions-section-icon">📖</span>
                            <h2>Tata Tertib Ujian</h2>
                        </div>

                        <ol class="cbt-instructions-rules">
                            ${rules.map((rule, index) => `
                                <li>
                                    <span class="cbt-instructions-rule-number">${index + 1}</span>
                                    <span>${escapeHTML(rule)}</span>
                                </li>
                            `).join('')}
                        </ol>
                    </section>

                    <section class="cbt-instructions-warning">
                        <span class="cbt-instructions-warning-icon">⚠️</span>
                        <div>
                            <strong>Perhatian</strong>
                            <p>
                                Aktivitas meninggalkan halaman ujian, berpindah tab,
                                atau keluar dari mode layar penuh dapat tercatat sebagai
                                pelanggaran sesuai pengaturan sistem dan kebijakan sekolah.
                            </p>
                        </div>
                    </section>

                    <section class="cbt-instructions-consent">
                        <label class="cbt-instructions-checkbox-label">
                            <input type="checkbox" id="cbt-instructions-agreement">
                            <span class="cbt-instructions-custom-check"></span>
                            <span>
                                Saya telah membaca dan memahami seluruh petunjuk serta
                                tata tertib ujian. Saya bersedia mengikuti ujian dengan
                                jujur, tertib, dan bertanggung jawab.
                            </span>
                        </label>
                    </section>

                    <div
                        id="cbt-instructions-feedback"
                        class="cbt-instructions-feedback"
                        role="alert"
                        aria-live="assertive"
                        hidden
                        style="margin:16px 0;padding:12px 14px;border:1px solid #fca5a5;border-radius:10px;background:#fef2f2;color:#991b1b;"
                    ></div>

                    <div class="cbt-instructions-actions">
                        <button type="button"
                            class="cbt-instructions-button cbt-instructions-button-secondary"
                            data-action="back">
                            Kembali
                        </button>

                        <button type="button"
                            class="cbt-instructions-button cbt-instructions-button-primary"
                            data-action="start"
                            disabled>
                            <span>Mulai Ujian</span>
                            <span aria-hidden="true">→</span>
                        </button>
                    </div>

                    <p class="cbt-instructions-footer-note">
                        SMK Muhammadiyah 3 Wates · Sistem CBT ASTS 2026/2027
                    </p>
                </main>

                <aside class="cbt-instructions-sidebar">
                    <div class="cbt-instructions-sidebar-card">
                        <div class="cbt-instructions-sidebar-icon">🎯</div>
                        <h3>Siap Mengikuti Asesmen?</h3>
                        <p>
                            Pastikan perangkat dan koneksi internet dalam kondisi baik
                            sebelum memulai.
                        </p>
                        <div class="cbt-instructions-sidebar-divider"></div>
                        <div class="cbt-instructions-check-item">
                            <span>✓</span> Identitas sudah benar
                        </div>
                        <div class="cbt-instructions-check-item">
                            <span>✓</span> Memahami tata tertib
                        </div>
                        <div class="cbt-instructions-check-item">
                            <span>✓</span> Perangkat siap digunakan
                        </div>
                    </div>

                    <div class="cbt-instructions-help">
                        <strong>Butuh bantuan?</strong>
                        <p>Hubungi pengawas apabila mengalami kendala sebelum atau selama ujian.</p>
                    </div>
                </aside>
            </div>
        </section>
    `;

    const agreement = container.querySelector('#cbt-instructions-agreement');
    const startButton = container.querySelector('[data-action="start"]');
    const feedback = container.querySelector('#cbt-instructions-feedback');
    const tokenInput = container.querySelector('#cbt-exam-token');

    function showFeedback(message) {
        feedback.textContent = message;
        feedback.hidden = !message;
    }

    function handleAgreementChange() {
        startButton.disabled = !agreement.checked || isStarting;
        if (agreement.checked) showFeedback('');
    }

    function handleTokenInput() {
        if (tokenInput?.value.trim()) showFeedback('');
    }

    function handleBack() {
        if (!isStarting) onBack();
    }

    async function handleStart() {
        if (!agreement.checked || isStarting) return;

        isStarting = true;
        startButton.disabled = true;
        startButton.innerHTML = '<span>Menyiapkan ujian...</span>';

        try {
            const token = tokenInput ? tokenInput.value.trim() : '';

            if (examination.tokenRequired && !token) {
                showFeedback('Token ujian wajib diisi. Silakan masukkan token dari pengawas.');
                tokenInput?.focus();
                throw new Error('Token ujian wajib diisi.');
            }

            showFeedback('');
            await onStart({
                student,
                exam,
                token,
                agreed: true
            });
        } catch (error) {
            console.error('Gagal memulai ujian:', error);

            isStarting = false;
            startButton.disabled = !agreement.checked;
            startButton.innerHTML = '<span>Mulai Ujian</span><span aria-hidden="true">→</span>';

            showFeedback(error?.message || 'Ujian belum dapat dibuka. Silakan coba lagi atau hubungi proktor.');
            throw error;
        }
    }

    agreement.addEventListener('change', handleAgreementChange);
    tokenInput?.addEventListener('input', handleTokenInput);

    container.querySelectorAll('[data-action="back"]').forEach(button => {
        button.addEventListener('click', handleBack);
    });

    startButton.addEventListener('click', handleStart);

    const instance = {
        destroy() {
            agreement.removeEventListener('change', handleAgreementChange);
            tokenInput?.removeEventListener('input', handleTokenInput);

            container.querySelectorAll('[data-action="back"]').forEach(button => {
                button.removeEventListener('click', handleBack);
            });

            startButton.removeEventListener('click', handleStart);
            container.innerHTML = '';
        }
    };

    activeInstructionsInstance = instance;

    return instance;
}

export function destroyPetunjukUjian() {
    if (activeInstructionsInstance) {
        activeInstructionsInstance.destroy();
        activeInstructionsInstance = null;
    }
}
