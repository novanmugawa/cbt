import { enterFullscreen, isFullscreen, isFullscreenSupported, onFullscreenChange } from '../../utils/fullscreen.js';
import {
    saveExamSession,
    getExamSession,
    saveExamQuestions,
    getExamQuestions,
    saveAnswer,
    getAllAnswers,
    markAnswersAsSubmitted,
    clearExamSession
} from '../../database/indexedDB.js';


let examCleanup = null;
let activeExamController = null;

/** Escape teks sebelum dimasukkan ke template HTML. */
function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function normalizeQuestion(question, index) {
    const options = Array.isArray(question.options)
        ? question.options
        : Array.isArray(question.question_options)
            ? question.question_options
            : [];

    return {
        id: question.id,
        number: index + 1,
        type: question.question_type || question.type || 'mcq',
        text: question.question_text || question.text || '',
        media: question.question_media || question.media || null,
        points: Number(question.points || 0),
        options: options.map((option, optionIndex) => ({
            id: option.id,
            label: option.option_label ||
                String.fromCharCode(65 + optionIndex),
            text: option.option_text || option.text || '',
            media: option.option_media || option.media || null
        }))
    };
}

function isEssayQuestion(question) {
    return ['essay', 'short_answer', 'long_answer'].includes(
        String(question.type).toLowerCase()
    );
}

function getQuestionAnswer(question, answers) {
    return answers[question.id] ?? '';
}

function formatRemainingTime(seconds) {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const remainingSeconds = safeSeconds % 60;

    return [hours, minutes, remainingSeconds]
        .map((value) => String(value).padStart(2, '0'))
        .join(':');
}

function getDeadline(session, durationMinutes) {
    const deadline = session.deadline_at ||
        session.ends_at ||
        session.end_at ||
        session.expires_at;

    if (deadline) {
        const timestamp = new Date(deadline).getTime();
        if (Number.isFinite(timestamp)) return timestamp;
    }

    const startedAt = session.started_at || session.start_at;

    if (startedAt && durationMinutes > 0) {
        const timestamp = new Date(startedAt).getTime();
        if (Number.isFinite(timestamp)) {
            return timestamp + durationMinutes * 60 * 1000;
        }
    }

    throw new Error(
        'Server tidak mengirim batas waktu ujian yang valid. Ujian tidak dapat dimulai agar waktu peserta tidak salah.'
    );
}

function getAnswerCount(questions, answers) {
    return questions.filter((question) => {
        const answer = answers[question.id];

        if (Array.isArray(answer)) return answer.length > 0;
        return String(answer ?? '').trim().length > 0;
    }).length;
}

function resolveMediaUrl(media) {
    if (!media) return '';

    // Kolom media Supabase disimpan sebagai array: [{ url: 'https://...' }].
    // Tetap dukung format string dan objek tunggal untuk data lama.
    const candidate = Array.isArray(media) ? media[0] : media;
    const url = typeof candidate === 'string'
        ? candidate
        : candidate && typeof candidate === 'object'
            ? candidate.url || candidate.signed_url || candidate.publicUrl
            : '';

    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return '';
    return url;
}

function renderQuestionMedia(media) {
    const url = resolveMediaUrl(media);
    if (!url) return '';

    return `
        <div class="exam-question-media">
            <img src="${escapeHTML(url)}" alt="Media soal" loading="lazy" tabindex="0" role="button" aria-label="Perbesar gambar soal">
        </div>
    `;
}

function renderOptionMedia(media) {
    const url = resolveMediaUrl(media);
    if (!url) return '';

    return `
        <img
            class="exam-option-media"
            src="${escapeHTML(url)}"
            alt="Media pilihan jawaban"
            loading="lazy"
            tabindex="0"
            role="button"
            aria-label="Perbesar gambar pilihan jawaban"
        >
    `;
}

function renderQuestionContent(question, answer) {
    const questionText = escapeHTML(question.text);
    const media = renderQuestionMedia(question.media);

    if (isEssayQuestion(question)) {
        return `
            <div class="exam-question-text">${questionText}</div>
            ${media}
            <div class="exam-essay-answer">
                <label for="exam-essay-input">Jawaban Anda</label>
                <textarea
                    id="exam-essay-input"
                    rows="8"
                    maxlength="10000"
                    placeholder="Tuliskan jawaban Anda di sini..."
                >${escapeHTML(answer)}</textarea>
                <div class="exam-essay-counter">
                    <span id="exam-essay-count">
                        ${String(answer || '').length}
                    </span>/10000 karakter
                </div>
            </div>
        `;
    }

    const selectedAnswer = String(answer ?? '');

    const options = question.options.map((option) => {
        const selected = selectedAnswer === String(option.id);

        return `
            <label class="exam-option ${selected ? 'selected' : ''}">
                <input
                    type="radio"
                    name="exam-answer"
                    value="${escapeHTML(option.id)}"
                    ${selected ? 'checked' : ''}
                >
                <span class="exam-option-content">
                    ${escapeHTML(option.text)}
                    ${renderOptionMedia(option.media)}
                </span>
            </label>
        `;
    }).join('');

    return `
        <div class="exam-question-text">${questionText}</div>
        ${media}
        <div class="exam-options" role="radiogroup" aria-label="Pilihan jawaban soal nomor ${question.number}">
            ${options || '<p class="exam-no-options">Pilihan jawaban belum tersedia.</p>'}
        </div>
    `;
}

function renderQuestionNavigation(questions, answers, currentIndex, doubtfulQuestions = new Set()) {
    return questions.map((question, index) => {
        const answer = answers[question.id];
        const answered = Array.isArray(answer)
            ? answer.length > 0
            : String(answer ?? '').trim().length > 0;

        const current = index === currentIndex;

        return `
            <button
                type="button"
                class="
                    exam-nav-number
                    ${answered ? 'answered' : 'unanswered'}
                    ${current ? 'current' : ''}
                    ${doubtfulQuestions.has(question.id) ? 'doubtful' : ''}
                "
                data-question-index="${index}"
                aria-label="Soal nomor ${index + 1}, ${answered ? 'sudah dijawab' : 'belum dijawab'}${doubtfulQuestions.has(question.id) ? ', ditandai ragu-ragu' : ''}${current ? ', soal aktif' : ''}"
                aria-current="${current ? 'step' : 'false'}"
            >
                <span>${index + 1}</span>
                ${doubtfulQuestions.has(question.id) ? '<span class="exam-nav-flag" aria-hidden="true">⚑</span>' : ''}
            </button>
        `;
    }).join('');
}

/**
 * Menampilkan halaman pengerjaan ujian.
 *
 * @param {HTMLElement} target Elemen tujuan.
 * @param {Object} options
 * @param {Object} options.student Data peserta.
 * @param {Object} options.exam Data ujian.
 * @param {Object} options.session Sesi ujian dari backend.
 * @param {Array} options.questions Daftar soal tanpa kunci jawaban.
 * @param {Function} options.onSubmit Callback pengiriman jawaban akhir.
 * @param {Function} options.onViolation Callback pelanggaran.
 * @param {Function} options.onHeartbeat Callback heartbeat berkala.
 */
export async function renderHalamanUjian(
    target,
    {
        student = {},
        exam = {},
        session = {},
        questions = [],
        onSubmit = async () => {},
        onViolation = () => {},
        onHeartbeat = async () => {}
    } = {}
) {
    if (!target) {
        throw new Error('Elemen halaman ujian tidak ditemukan.');
    }

    if (!session.id) {
        throw new Error('ID sesi ujian tidak ditemukan.');
    }

    if (!Array.isArray(questions) || questions.length === 0) {
        throw new Error('Daftar soal ujian belum tersedia.');
    }

    destroyHalamanUjian();

    const normalizedQuestions = questions.map(normalizeQuestion);

    if (normalizedQuestions.some((question) => !question.id)) {
        throw new Error('Terdapat soal tanpa ID yang valid.');
    }

    const sessionId = session.id;
    const durationMinutes = Number(
        exam.duration_minutes || exam.duration || 0
    );

    const deadline = getDeadline(session, durationMinutes);

    let currentIndex = 0;
    let localSessionRecord = null;
    let navigationSaveQueue = Promise.resolve();
    let answers = {};
    const doubtfulQuestions = new Set();
    let isSubmitting = false;
    let isExpired = false;
    let violationCount = Number(session.violation_count || 0);
    let lastViolationAt = 0;
    let isSessionLocked = false;
    let violationOverlay = null;
    let saveQueue = Promise.resolve();
    const saveFailures = new Map();
    let timerInterval = null;
    let heartbeatInterval = null;
    let monitorStarted = false;
    let examRuntimeStarted = false;
    let heartbeatInFlight = false;
    let serverClockOffsetMs = 0;
    // Jangan izinkan timer lokal mengirim jawaban sebelum jam server berhasil disinkronkan.
    // Jam perangkat peserta dapat berbeda dari jam database/server.
    let hasServerTimeSync = false;
    let fullscreenWasActive = isFullscreen();
    let removeFullscreenListener = null;

    const maxViolations = Number(
        exam.max_violations ?? session.max_violations ?? 3
    );

    const violationLimit = Number.isFinite(maxViolations) &&
        maxViolations >= 1
        ? maxViolations
        : 3;

    const studentName = escapeHTML(
        student.full_name || student.name || student.nama || 'Peserta'
    );

    const examName = escapeHTML(
        exam.title || exam.exam_name || exam.name || 'Ujian ASTS'
    );

    try {
        const storedSession = await getExamSession(sessionId);
        const savedIndex = Number(storedSession?.currentQuestionIndex);
        currentIndex = Number.isInteger(savedIndex) &&
            savedIndex >= 0 &&
            savedIndex < normalizedQuestions.length
            ? savedIndex
            : 0;

        violationCount = Math.max(
            violationCount,
            Number(storedSession?.violationCount || 0)
        );

        localSessionRecord = {
            sessionId,
            ...session,
            violationCount,
            profileId: student.profile_id || session.profile_id || null,
            examId: exam.id || session.exam_id || null,
            examTitle: exam.title || null,
            examSnapshot: {
                id: exam.id || session.exam_id || null,
                title: exam.title || 'Ujian ASTS',
                duration_minutes: exam.duration_minutes || exam.duration || 0,
                fullscreen_required: Boolean(exam.fullscreen_required),
                heartbeat_seconds: exam.heartbeat_seconds || 20,
                max_violations: exam.max_violations || 3
            },
            studentSnapshot: {
                id: student.id || null,
                profile_id: student.profile_id || null,
                full_name: student.full_name || student.name || 'Peserta',
                username: student.username || ''
            },
            deadlineAt: session.deadline_at || null,
            currentQuestionIndex: currentIndex
        };

        await saveExamSession(localSessionRecord);
        await saveExamQuestions(sessionId, normalizedQuestions);
        const storedQuestions = await getExamQuestions(sessionId);

        if (storedQuestions.length !== normalizedQuestions.length) {
            throw new Error('Daftar soal belum tersimpan lengkap di perangkat.');
        }

        const savedRecords = await getAllAnswers(sessionId);

        savedRecords.forEach((record) => {
            const validQuestion = normalizedQuestions.some(
                (question) => question.id === record.questionId
            );

            if (validQuestion && record.syncStatus !== 'submitted') {
                answers[record.questionId] = record.answerData ?? record.answer ?? '';
                if (record.isDoubtful) doubtfulQuestions.add(record.questionId);
            }
        });
    } catch (error) {
        console.error('Tidak dapat memulihkan jawaban lokal:', error);
        throw new Error(
            'Penyimpanan jawaban lokal tidak dapat dibuka. Ujian dihentikan untuk mencegah jawaban hilang. Muat ulang halaman atau hubungi proktor.'
        );
    }

    target.innerHTML = `
        <section class="cbt-exam-page">

            <div
                id="exam-fullscreen-gate"
                hidden
                style="position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.96);display:none;align-items:center;justify-content:center;padding:24px;color:#fff;text-align:center;"
            >
                <div style="max-width:520px;">
                    <h2>Mode layar penuh diperlukan</h2>
                    <p>Ujian ini mewajibkan mode layar penuh. Aktifkan layar penuh sebelum mulai mengerjakan soal. Jangan keluar dari mode ini selama ujian.</p>
                    <button type="button" id="exam-enter-fullscreen" style="padding:12px 20px;border:0;border-radius:10px;font-weight:700;cursor:pointer;">
                        Aktifkan Layar Penuh dan Mulai
                    </button>
                    <p id="exam-fullscreen-error" role="alert" style="margin-top:12px;color:#fecaca;"></p>
                </div>
            </div>

            <header class="cbt-exam-header">
                <div class="cbt-exam-brand">
                    <div class="cbt-exam-logo">CBT</div>
                    <div>
                        <strong>CBT ASTS</strong>
                        <span>${examName}</span>
                    </div>
                </div>

                <div class="cbt-exam-participant">
                    <span>Peserta</span>
                    <strong>${studentName}</strong>
                </div>

                <div class="cbt-exam-timer">
                    <span>SISA WAKTU</span>
                    <strong id="exam-timer" role="timer" aria-label="Sisa waktu ujian" aria-live="off">--:--:--</strong>
                </div>
            </header>

            <div class="cbt-exam-statusbar">
                <div class="exam-save-status" id="exam-save-status" role="status" aria-live="polite" aria-atomic="true">
                    <span class="save-status-dot"></span>
                    Jawaban tersimpan di perangkat
                </div>
                <div class="exam-connection-status" id="exam-connection-status" role="status" aria-live="polite" aria-atomic="true">
                    Memeriksa koneksi...
                </div>
            </div>

            <div class="cbt-exam-layout">

                <main class="cbt-exam-main">

                    <div class="cbt-question-top">
                        <div>
                            <span class="cbt-question-label">LEMBAR SOAL</span>
                            <h1 id="exam-question-heading" tabindex="-1" aria-live="polite">
                                Soal Nomor 1
                            </h1>
                        </div>

                        <span class="cbt-question-type" id="exam-question-type">
                            Pilihan Ganda
                        </span>
                    </div>

                    <div class="cbt-question-card" id="exam-question-card">
                    </div>

                    <div class="cbt-question-actions">
                        <button
                            type="button"
                            id="exam-previous"
                            class="cbt-navigation-button secondary"
                        >
                            ← Sebelumnya
                        </button>

                        <button
                            type="button"
                            id="exam-mark-doubtful"
                            class="cbt-navigation-button doubtful"
                            aria-pressed="false"
                        >
                            ⚑ Ragu-ragu
                        </button>

                        <button
                            type="button"
                            id="exam-clear-answer"
                            class="cbt-navigation-button clear"
                        >
                            Hapus Jawaban
                        </button>

                        <button
                            type="button"
                            id="exam-next"
                            class="cbt-navigation-button primary"
                        >
                            Selanjutnya →
                        </button>
                    </div>

                </main>

                <aside class="cbt-exam-sidebar">

                    <div class="cbt-sidebar-card">
                        <div class="cbt-sidebar-heading">
                            <div>
                                <h2>Navigasi Soal</h2>
                                <p>Pilih nomor untuk berpindah soal</p>
                            </div>
                        </div>

                        <div class="cbt-question-progress">
                            <div class="cbt-progress-track">
                                <div
                                    class="cbt-progress-fill"
                                    id="exam-progress-fill"
                                    role="progressbar"
                                    aria-label="Progres jawaban ujian"
                                    aria-valuemin="0"
                                    aria-valuemax="${normalizedQuestions.length}"
                                    aria-valuenow="0"
                                    aria-valuetext="0 dari ${normalizedQuestions.length} soal dijawab"
                                ></div>
                            </div>
                            <div class="cbt-progress-text">
                                <strong id="exam-answered-count" aria-live="polite" aria-atomic="true">0</strong>
                                <span> dari ${normalizedQuestions.length} soal dijawab</span>
                            </div>
                        </div>

                        <div
                            class="cbt-question-navigation"
                            id="exam-question-navigation"
                        ></div>

                        <div class="cbt-navigation-legend">
                            <div>
                                <span class="legend-box answered"></span>
                                Sudah dijawab
                            </div>
                            <div>
                                <span class="legend-box unanswered"></span>
                                Belum dijawab
                            </div>
                            <div>
                                <span class="legend-box current"></span>
                                Soal aktif
                            </div>
                            <div>
                                <span class="legend-box doubtful"></span>
                                Ragu-ragu
                            </div>
                        </div>
                    </div>

                    <div class="cbt-sidebar-card cbt-submit-card">
                        <h3>Selesaikan Ujian</h3>
                        <p>
                            Pastikan seluruh jawaban sudah diperiksa sebelum
                            mengirim hasil ujian.
                        </p>
                        <button
                            type="button"
                            id="exam-submit-button"
                            class="cbt-submit-button"
                        >
                            Selesai dan Kirim Jawaban
                        </button>
                        <span class="cbt-submit-note">
                            Jawaban akhir akan dikirim ke server.
                        </span>
                    </div>

                    <div class="cbt-violation-indicator">
                        <span class="violation-indicator-icon">!</span>
                        <div>
                            <strong>Pengawasan Ujian</strong>
                            <span id="exam-violation-count" role="status" aria-live="polite" aria-atomic="true">
                                Pelanggaran: 0/${violationLimit}
                            </span>
                        </div>
                    </div>

                </aside>
            </div>

            <footer class="cbt-exam-footer">
                <span>CBT ASTS · SMK Muhammadiyah 3 Wates</span>
                <span>Jangan tutup halaman selama ujian berlangsung.</span>
            </footer>

            <div
                class="cbt-exam-dialog-backdrop"
                id="exam-submit-dialog"
                hidden
            >
                <div
                    class="cbt-exam-dialog"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="exam-dialog-title"
                >
                    <div class="cbt-dialog-icon">?</div>
                    <h2 id="exam-dialog-title">Selesaikan Ujian?</h2>
                    <p id="exam-dialog-message">
                        Apakah Anda yakin ingin mengirim jawaban akhir?
                    </p>
                    <div class="cbt-dialog-actions">
                        <button
                            type="button"
                            id="exam-dialog-cancel"
                            class="cbt-dialog-cancel"
                        >
                            Periksa Kembali
                        </button>
                        <button
                            type="button"
                            id="exam-dialog-confirm"
                            class="cbt-dialog-confirm"
                        >
                            Ya, Kirim Jawaban
                        </button>
                    </div>
                </div>
            </div>

        </section>
    `;

    const $ = (selector) => target.querySelector(selector);

    const timerElement = $('#exam-timer');
    const questionHeading = $('#exam-question-heading');
    const questionType = $('#exam-question-type');
    const questionCard = $('#exam-question-card');
    const navigation = $('#exam-question-navigation');
    const answeredCount = $('#exam-answered-count');
    const progressFill = $('#exam-progress-fill');
    const saveStatus = $('#exam-save-status');
    const connectionStatus = $('#exam-connection-status');
    const violationDisplay = $('#exam-violation-count');
    const fullscreenGate = $('#exam-fullscreen-gate');
    const fullscreenButton = $('#exam-enter-fullscreen');
    const fullscreenError = $('#exam-fullscreen-error');

    function setSaveStatus(message, state = 'saved') {
        saveStatus.className = `exam-save-status ${state}`;
        saveStatus.innerHTML = `
            <span class="save-status-dot"></span>
            ${escapeHTML(message)}
        `;
    }

    function updateConnectionStatus() {
        const online = navigator.onLine;

        connectionStatus.textContent = online
            ? '● Terhubung ke internet'
            : '● Koneksi terputus';

        connectionStatus.className = online
            ? 'exam-connection-status online'
            : 'exam-connection-status offline';
    }

    function updateProgress() {
        const count = getAnswerCount(normalizedQuestions, answers);
        const percentage = normalizedQuestions.length
            ? (count / normalizedQuestions.length) * 100
            : 0;

        answeredCount.textContent = String(count);
        progressFill.style.width = `${percentage}%`;
        progressFill.setAttribute('aria-valuenow', String(count));
        progressFill.setAttribute(
            'aria-valuetext',
            `${count} dari ${normalizedQuestions.length} soal dijawab`
        );

        navigation.innerHTML = renderQuestionNavigation(
            normalizedQuestions,
            answers,
            currentIndex,
            doubtfulQuestions
        );
    }

    function updateNavigationButtons() {
        $('#exam-previous').disabled = currentIndex === 0;
        $('#exam-next').disabled = currentIndex === normalizedQuestions.length - 1;
        const question = normalizedQuestions[currentIndex];
        const marked = doubtfulQuestions.has(question.id);
        const button = $('#exam-mark-doubtful');
        button.classList.toggle('active', marked);
        button.setAttribute('aria-pressed', String(marked));
        button.textContent = marked ? '⚑ Ditandai ragu-ragu' : '⚑ Tandai ragu-ragu';
    }

    function renderCurrentQuestion() {
        const question = normalizedQuestions[currentIndex];
        if (!question) return;

        questionHeading.textContent = `Soal Nomor ${currentIndex + 1}`;

        questionType.textContent = isEssayQuestion(question)
            ? 'Esai'
            : 'Pilihan Ganda';

        questionCard.innerHTML = renderQuestionContent(
            question,
            getQuestionAnswer(question, answers)
        );

        updateNavigationButtons();
        updateProgress();
    }

    function queueAnswerSave(questionId, answer, isDoubtful = doubtfulQuestions.has(questionId)) {
        setSaveStatus('Menyimpan jawaban...', 'saving');

        const task = saveQueue.then(() =>
            saveAnswer({
                sessionId,
                questionId,
                answerData: answer,
                isDoubtful
            })
        );

        // Antrean berikutnya tetap berjalan, tetapi kegagalan tidak disamarkan.
        saveQueue = task.then(() => {
            saveFailures.delete(questionId);
            setSaveStatus(
                saveFailures.size
                    ? 'Ada jawaban yang belum tersimpan'
                    : 'Jawaban tersimpan di perangkat',
                saveFailures.size ? 'error' : 'saved'
            );
        }).catch((error) => {
            saveFailures.set(questionId, error);
            console.error('Gagal menyimpan jawaban:', error);
            setSaveStatus('Gagal menyimpan jawaban lokal', 'error');
        });

        // Error dicatat di saveFailures dan diperiksa saat submit.
        // Tangani rejection di sini agar event input tidak menghasilkan
        // unhandled promise rejection.
        return task.catch(() => false);
    }

    function setAnswer(questionId, answer) {
        answers[questionId] = answer;
        queueAnswerSave(questionId, answer);
        updateProgress();
    }

    function clearCurrentAnswer() {
        const question = normalizedQuestions[currentIndex];

        delete answers[question.id];

        queueAnswerSave(question.id, '');
        renderCurrentQuestion();
    }

    function moveToQuestion(index) {
        if (index < 0 || index >= normalizedQuestions.length) return;

        currentIndex = index;
        renderCurrentQuestion();

        // Pindahkan perhatian ke awal soal baru, terutama agar peserta
        // tidak tertinggal di posisi scroll bawah pada layar ponsel.
        questionHeading.focus({ preventScroll: true });
        questionHeading.scrollIntoView({ behavior: 'smooth', block: 'start' });

        // Simpan posisi terakhir secara lokal agar refresh tidak
        // mengembalikan peserta ke soal nomor satu.
        navigationSaveQueue = navigationSaveQueue
            .then(() => saveExamSession({
                ...localSessionRecord,
                currentQuestionIndex: currentIndex
            }))
            .catch((error) => {
                console.error('Gagal menyimpan posisi soal:', error);
                setSaveStatus('Posisi soal belum tersimpan di perangkat', 'error');
            });
    }

    function handleQuestionInput(event) {
        const question = normalizedQuestions[currentIndex];

        if (event.target.matches('input[name="exam-answer"]')) {
            setAnswer(question.id, event.target.value);

            questionCard.querySelectorAll('.exam-option').forEach((option) => {
                const radio = option.querySelector('input');
                option.classList.toggle('selected', Boolean(radio?.checked));
            });
        }

        if (event.target.matches('#exam-essay-input')) {
            setAnswer(question.id, event.target.value);

            const counter = $('#exam-essay-count');
            if (counter) {
                counter.textContent = String(event.target.value.length);
            }
        }
    }

    function lockExamUI(message = 'Sesi ujian dikunci. Hubungi proktor.') {
        if (isSessionLocked) return;
        isSessionLocked = true;

        setSaveStatus(message, 'error');
        if (timerInterval) window.clearInterval(timerInterval);
        if (heartbeatInterval) window.clearInterval(heartbeatInterval);

        target.querySelectorAll('button, input, textarea, select').forEach((element) => {
            element.disabled = true;
        });

        if (!violationOverlay) {
            violationOverlay = document.createElement('div');
            violationOverlay.className = 'exam-session-locked-overlay';
            violationOverlay.setAttribute('role', 'alertdialog');
            violationOverlay.setAttribute('aria-modal', 'true');
            violationOverlay.setAttribute('aria-labelledby', 'exam-locked-title');
            violationOverlay.style.cssText = [
                'position:fixed', 'inset:0', 'z-index:100001',
                'display:flex', 'align-items:center', 'justify-content:center',
                'padding:24px', 'background:rgba(15,23,42,.96)',
                'color:#fff', 'text-align:center'
            ].join(';');
            violationOverlay.innerHTML = `
                <div style="max-width:520px;padding:28px;border:1px solid rgba(255,255,255,.2);border-radius:16px;background:#1e293b">
                    <div style="font-size:42px;margin-bottom:12px" aria-hidden="true">🔒</div>
                    <h2 id="exam-locked-title" style="margin:0 0 12px">Sesi Ujian Terkunci</h2>
                    <p style="line-height:1.6;margin:0">${escapeHTML(message)}</p>
                    <p style="margin:14px 0 0;color:#cbd5e1">Jawaban yang sudah tersimpan tetap dipertahankan. Minta Proktor memeriksa dan membuka kembali sesi Anda.</p>
                </div>
            `;
            document.body.append(violationOverlay);
        }
    }

    function recordViolation(reason) {
        const now = Date.now();

        if (isSessionLocked || isSubmitting || now - lastViolationAt < 1500) return;

        lastViolationAt = now;
        violationCount += 1;

        if (localSessionRecord) {
            navigationSaveQueue = navigationSaveQueue
                .then(() => saveExamSession({
                    ...localSessionRecord,
                    violationCount
                }))
                .catch((error) => {
                    console.error('Gagal menyimpan jumlah pelanggaran lokal:', error);
                    setSaveStatus('Jumlah pelanggaran belum tersimpan di perangkat', 'error');
                });
        }

        violationDisplay.textContent =
            `Pelanggaran: ${violationCount}/${violationLimit}`;

        const reachedLimit = violationCount >= violationLimit;
        setSaveStatus(
            reachedLimit
                ? 'Batas pelanggaran tercapai. Sistem sedang mengunci sesi...'
                : `Pelanggaran ke-${violationCount} tercatat lokal. Jangan keluar dari halaman ujian.`,
            'error'
        );

        // Ketika batas tercapai, kunci antarmuka segera. Server tetap menjadi
        // sumber kebenaran untuk status sesi dan pembukaan kembali oleh proktor.
        if (reachedLimit) {
            lockExamUI('Batas maksimum pelanggaran tercapai. Sesi sedang diverifikasi server dan menunggu pemeriksaan proktor.');
        }

        Promise.resolve()
            .then(() => onViolation({
                sessionId,
                reason,
                count: violationCount,
                limit: violationLimit,
                occurredAt: new Date().toISOString()
            }))
            .then(async (result) => {
                if (!result?.success) {
                    const message = result?.message || 'Pelanggaran gagal dikirim ke server.';
                    console.error('Pengiriman pelanggaran ditolak:', message);
                    setSaveStatus(message, 'error');
                    if (reachedLimit) {
                        lockExamUI('Batas pelanggaran tercapai, tetapi server belum dapat dihubungi. Jangan lanjutkan ujian; hubungi proktor.');
                    }
                    return;
                }

                const serverResult = result.data || result.result || {};
                const serverCount = Number(serverResult.violation_count ?? serverResult.occurrence_number);
                if (Number.isFinite(serverCount) && serverCount >= 0) {
                    violationCount = serverCount;
                    violationDisplay.textContent = `Pelanggaran: ${violationCount}/${violationLimit}`;
                    if (localSessionRecord) {
                        localSessionRecord.violationCount = violationCount;
                        await saveExamSession({ ...localSessionRecord, violationCount });
                    }
                }

                if (
                    serverResult.status === 'locked' ||
                    serverResult.status === 'cancelled' ||
                    serverResult.action_taken === 'locked' ||
                    serverResult.action_taken === 'terminated'
                ) {
                    lockExamUI(
                        serverResult.message ||
                        'Batas pelanggaran tercapai. Sesi ujian dikunci oleh sistem. Hubungi proktor.'
                    );
                    return;
                }

                if (!reachedLimit) {
                    setSaveStatus(
                        serverResult.message || `Pelanggaran ${violationCount}/${violationLimit} tercatat di server.`,
                        'warning'
                    );
                }
            })
            .catch((error) => {
                console.error('Pengiriman pelanggaran gagal:', error);
                setSaveStatus(error?.message || 'Gagal mengirim pelanggaran ke server.', 'error');
                if (reachedLimit) {
                    lockExamUI('Batas pelanggaran tercapai, tetapi server belum dapat dihubungi. Jangan lanjutkan ujian; hubungi proktor.');
                }
            });
    }

    function handleVisibilityChange() {
        if (document.hidden) {
            recordViolation('tab_hidden');
        }
    }

    function handleWindowBlur() {
        if (!document.hidden) {
            recordViolation('window_blur');
        }
    }

    function handleFullscreenChange() {
        if (!exam.fullscreen_required) return;
        const active = isFullscreen();

        if (fullscreenWasActive && !active) {
            recordViolation('fullscreen_exit');
            fullscreenGate.hidden = false;
            fullscreenGate.style.display = 'flex';
            fullscreenError.textContent = 'Anda keluar dari layar penuh. Aktifkan kembali untuk melanjutkan ujian.';
        } else if (active) {
            fullscreenGate.hidden = true;
            fullscreenGate.style.display = 'none';
            fullscreenError.textContent = '';
        }

        fullscreenWasActive = active;
    }

    async function handleEnterFullscreen() {
        try {
            await enterFullscreen(document.documentElement);
            if (!isFullscreen()) {
                throw new Error('Mode layar penuh belum aktif. Silakan coba kembali.');
            }
            fullscreenWasActive = true;
            fullscreenGate.hidden = true;
            fullscreenGate.style.display = 'none';
            fullscreenError.textContent = '';
            await startExamRuntime();
        } catch (error) {
            fullscreenError.textContent = error.message || 'Gagal mengaktifkan layar penuh.';
        }
    }

    async function startExamRuntime() {
        if (examRuntimeStarted) return;
        examRuntimeStarted = true;

        updateTimer();
        timerInterval = window.setInterval(updateTimer, 1000);
        const heartbeatSeconds = Math.min(120, Math.max(5, Number(exam.heartbeat_seconds) || 20));
        heartbeatInterval = window.setInterval(sendHeartbeat, heartbeatSeconds * 1000);
        monitorStarted = true;
        await sendHeartbeat();
    }

    function handleOnline() {
        updateConnectionStatus();
    }

    function handleOffline() {
        updateConnectionStatus();
    }

    async function sendHeartbeat() {
        if (heartbeatInFlight || isSubmitting || !examRuntimeStarted) return;

        heartbeatInFlight = true;

        try {
            const status = await onHeartbeat({
                sessionId,
                currentQuestion: currentIndex + 1,
                answeredCount: getAnswerCount(normalizedQuestions, answers),
                violationCount,
                online: navigator.onLine,
                timestamp: new Date().toISOString()
            });

            // Sinkronkan jam perangkat dengan waktu server agar perubahan jam
            // komputer peserta tidak menggeser countdown lokal.
            const serverTimeMs = Date.parse(status?.serverTime || '');
            if (Number.isFinite(serverTimeMs)) {
                serverClockOffsetMs = serverTimeMs - Date.now();
                hasServerTimeSync = true;
                updateTimer();
            }

            // Server adalah sumber kebenaran batas waktu. Jika server menyatakan
            // waktu habis, kirim jawaban lokal tanpa menunggu jam perangkat.
            if (status?.shouldSubmit && !isSubmitting) {
                isExpired = true;
                await confirmSubmit();
            }
        } catch (error) {
            console.error('Heartbeat gagal:', error);
        } finally {
            heartbeatInFlight = false;
        }
    }

    function updateTimer() {
        const remaining = Math.max(
            0,
            Math.ceil((deadline - (Date.now() + serverClockOffsetMs)) / 1000)
        );

        timerElement.textContent = formatRemainingTime(remaining);

        timerElement.classList.toggle('warning', remaining <= 300);
        timerElement.classList.toggle('danger', remaining <= 60);

        // Deadline hanya boleh memicu submit otomatis setelah waktu server diterima.
        // Sebelum sinkronisasi pertama, jam lokal tidak boleh mengakhiri ujian.
        if (remaining <= 0 && hasServerTimeSync && !isExpired) {
            isExpired = true;
            setSaveStatus('Waktu ujian telah berakhir', 'error');
            void submitExam(true).catch((error) => {
                // confirmSubmit sudah menampilkan status gagal dan mempertahankan
                // jawaban lokal. Tangani rejection agar tidak menjadi unhandled.
                console.warn('Submit otomatis menunggu koneksi:', error);
            });
        }
    }

    function showSubmitDialog(expired = false) {
        const unanswered = normalizedQuestions.length -
            getAnswerCount(normalizedQuestions, answers);

        $('#exam-dialog-title').textContent = expired
            ? 'Waktu Ujian Berakhir'
            : 'Selesaikan Ujian?';

        $('#exam-dialog-message').textContent = expired
            ? `Waktu telah habis. Terdapat ${unanswered} soal yang belum dijawab. Jawaban yang tersimpan akan dikirim.`
            : `Masih ada ${unanswered} soal yang belum dijawab. Apakah Anda yakin ingin mengirim jawaban akhir?`;

        $('#exam-dialog-cancel').hidden = expired;
        $('#exam-dialog-confirm').textContent = expired
            ? 'Kirim Jawaban'
            : 'Ya, Kirim Jawaban';

        $('#exam-submit-dialog').hidden = false;
        const cancelButton = $('#exam-dialog-cancel');
        const confirmButton = $('#exam-dialog-confirm');
        (expired ? confirmButton : cancelButton).focus();
    }

    async function submitExam(expired = false) {
        if (isSubmitting) return;

        if (!expired) {
            showSubmitDialog(false);
            return;
        }

        await confirmSubmit();
    }

    async function confirmSubmit() {
        if (isSubmitting) return;

        isSubmitting = true;

        $('#exam-dialog-confirm').disabled = true;
        $('#exam-dialog-confirm').textContent = 'Mengirim...';
        $('#exam-dialog-cancel').disabled = true;
        $('#exam-submit-button').disabled = true;

        try {
            await Promise.all([saveQueue, navigationSaveQueue]);

            if (saveFailures.size > 0) {
                throw new Error(
                    'Ada jawaban yang belum tersimpan di perangkat. Periksa koneksi penyimpanan browser dan coba lagi.'
                );
            }

            const finalAnswers = normalizedQuestions.map((question) => ({
                question_id: question.id,
                answer: answers[question.id] ?? ''
            }));

            await onSubmit({
                sessionId,
                answers: finalAnswers,
                violationCount,
                submittedAt: new Date().toISOString(),
                expired: isExpired
            });

            await markAnswersAsSubmitted(sessionId);

            // Hapus salinan lokal hanya setelah server mengonfirmasi submit.
            // Ini mencegah jawaban peserta tertinggal di perangkat bersama.
            try {
                await clearExamSession(sessionId);
                setSaveStatus('Jawaban berhasil dikirim dan data lokal dibersihkan', 'saved');
            } catch (cleanupError) {
                console.warn('Jawaban terkirim, tetapi pembersihan data lokal gagal:', cleanupError);
                setSaveStatus('Jawaban terkirim; data lokal perlu dibersihkan', 'error');
            }

        } catch (error) {
            console.error('Pengiriman jawaban gagal:', error);

            isSubmitting = false;
            $('#exam-dialog-confirm').disabled = false;
            $('#exam-dialog-confirm').textContent = 'Coba Kirim Lagi';
            $('#exam-dialog-cancel').disabled = false;
            $('#exam-submit-button').disabled = false;

            setSaveStatus(
                'Pengiriman gagal. Jawaban lokal tetap dipertahankan.',
                'error'
            );

            throw error;
        }
    }

    function handleNavigationClick(event) {
        const button = event.target.closest('[data-question-index]');
        if (!button) return;

        moveToQuestion(Number(button.dataset.questionIndex));
    }

    function handlePrevious() {
        moveToQuestion(currentIndex - 1);
    }

    function handleNext() {
        moveToQuestion(currentIndex + 1);
    }

    function handleClear() {
        clearCurrentAnswer();
    }

    function handleMarkDoubtful() {
        const question = normalizedQuestions[currentIndex];
        if (!question) return;
        if (doubtfulQuestions.has(question.id)) doubtfulQuestions.delete(question.id);
        else doubtfulQuestions.add(question.id);
        queueAnswerSave(question.id, answers[question.id] ?? '', doubtfulQuestions.has(question.id));
        updateNavigationButtons();
        updateProgress();
    }

    function handleSubmitButton() {
        showSubmitDialog(false);
    }

    function handleDialogCancel() {
        if (isExpired || isSubmitting) return;
        $('#exam-submit-dialog').hidden = true;
        $('#exam-submit-button').focus();
    }

    function handleDialogKeyDown(event) {
        const dialog = $('#exam-submit-dialog');
        if (dialog.hidden) return;

        const cancelButton = $('#exam-dialog-cancel');
        const confirmButton = $('#exam-dialog-confirm');
        const focusable = [cancelButton, confirmButton].filter(
            (button) => !button.hidden && !button.disabled
        );

        if (event.key === 'Escape') {
            if (!isExpired && !isSubmitting) {
                event.preventDefault();
                handleDialogCancel();
            }
            return;
        }

        if (event.key !== 'Tab' || focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    async function handleDialogConfirm() {
        try {
            await confirmSubmit();
        } catch {
            // Jika gagal, fokus kembali ke tombol agar peserta dapat mencoba lagi.
            $('#exam-dialog-confirm')?.focus();
        }
    }

    let activeImagePreview = null;

    function closeImagePreview() {
        if (!activeImagePreview) return;
        const { overlay, sourceImage, onKeyDown } = activeImagePreview;
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        activeImagePreview = null;
        if (sourceImage?.isConnected) sourceImage.focus?.();
    }

    function openImagePreview(sourceImage) {
        if (!sourceImage || activeImagePreview) return;

        const imageUrl = sourceImage.currentSrc || sourceImage.src;
        if (!/^https?:\/\//i.test(imageUrl)) return;

        const overlay = document.createElement('div');
        overlay.className = 'exam-image-preview-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Perbesar gambar soal');

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'exam-image-preview-close';
        closeButton.setAttribute('aria-label', 'Tutup gambar');
        closeButton.textContent = '×';

        const enlargedImage = document.createElement('img');
        enlargedImage.className = 'exam-image-preview-full';
        enlargedImage.src = imageUrl;
        enlargedImage.alt = sourceImage.alt || 'Gambar soal diperbesar';

        const hint = document.createElement('span');
        hint.className = 'exam-image-preview-hint';
        hint.textContent = 'Klik di luar gambar atau tekan Esc untuk menutup';

        const content = document.createElement('div');
        content.className = 'exam-image-preview-content';
        content.append(enlargedImage, hint);
        overlay.append(closeButton, content);
        document.body.append(overlay);

        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeImagePreview();
                return;
            }

            // Jaga fokus tetap berada di dalam dialog gambar.
            if (event.key === 'Tab') {
                event.preventDefault();
                closeButton.focus();
            }
        };

        closeButton.addEventListener('click', closeImagePreview);
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) closeImagePreview();
        });
        content.addEventListener('click', (event) => event.stopPropagation());
        document.addEventListener('keydown', onKeyDown);

        activeImagePreview = { overlay, sourceImage, onKeyDown };
        closeButton.focus();
    }

    const getPreviewImage = (target) =>
        target instanceof Element
            ? target.closest('.exam-question-media img, .exam-option-media')
            : null;

    questionCard.addEventListener('click', (event) => {
        const image = getPreviewImage(event.target);
        if (image) openImagePreview(image);
    });

    questionCard.addEventListener('keydown', (event) => {
        const image = getPreviewImage(event.target);
        if (!image || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        openImagePreview(image);
    });

    const handleBeforeUnload = (event) => {
        if (isSubmitting) return;

        event.preventDefault();
        event.returnValue = '';
    };

    questionCard.addEventListener('change', handleQuestionInput);
    questionCard.addEventListener('input', handleQuestionInput);
    navigation.addEventListener('click', handleNavigationClick);

    $('#exam-previous').addEventListener('click', handlePrevious);
    $('#exam-next').addEventListener('click', handleNext);
    $('#exam-clear-answer').addEventListener('click', handleClear);
    $('#exam-mark-doubtful').addEventListener('click', handleMarkDoubtful);
    $('#exam-submit-button').addEventListener('click', handleSubmitButton);

    $('#exam-dialog-cancel').addEventListener('click', handleDialogCancel);
    $('#exam-dialog-confirm').addEventListener('click', handleDialogConfirm);
    document.addEventListener('keydown', handleDialogKeyDown);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeunload', handleBeforeUnload);

    updateConnectionStatus();
    renderCurrentQuestion();
    updateTimer();

    if (exam.fullscreen_required) {
        removeFullscreenListener = onFullscreenChange(handleFullscreenChange);

        if (!isFullscreenSupported()) {
            fullscreenButton.disabled = true;
            fullscreenError.textContent = 'Browser ini tidak mendukung fullscreen. Hubungi proktor untuk bantuan.';
        } else {
            fullscreenButton.addEventListener('click', handleEnterFullscreen);
        }

        if (!isFullscreen()) {
            fullscreenGate.hidden = false;
            fullscreenGate.style.display = 'flex';
        } else {
            fullscreenGate.hidden = true;
            fullscreenGate.style.display = 'none';
            await startExamRuntime();
        }
    } else {
        await startExamRuntime();
    }

    const cleanup = () => {
        if (timerInterval) window.clearInterval(timerInterval);
        if (heartbeatInterval) window.clearInterval(heartbeatInterval);

        questionCard.removeEventListener('change', handleQuestionInput);
        questionCard.removeEventListener('input', handleQuestionInput);
        navigation.removeEventListener('click', handleNavigationClick);

        $('#exam-previous')?.removeEventListener('click', handlePrevious);
        $('#exam-next')?.removeEventListener('click', handleNext);
        $('#exam-clear-answer')?.removeEventListener('click', handleClear);
        $('#exam-mark-doubtful')?.removeEventListener('click', handleMarkDoubtful);
        $('#exam-submit-button')?.removeEventListener('click', handleSubmitButton);

        $('#exam-dialog-cancel')?.removeEventListener('click', handleDialogCancel);
        $('#exam-dialog-confirm')?.removeEventListener('click', handleDialogConfirm);
        document.removeEventListener('keydown', handleDialogKeyDown);
        fullscreenButton?.removeEventListener('click', handleEnterFullscreen);
        if (removeFullscreenListener) {
            removeFullscreenListener();
            removeFullscreenListener = null;
        }

        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('blur', handleWindowBlur);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('beforeunload', handleBeforeUnload);

        monitorStarted = false;
    };

    examCleanup = cleanup;

    activeExamController = {
        getAnswers: () => ({ ...answers }),
        getViolationCount: () => violationCount,
        getCurrentQuestion: () => currentIndex + 1,
        savePendingAnswers: () => saveQueue,
        submit: () => confirmSubmit(),
        destroy: cleanup
    };

    return activeExamController;
}

export function getActiveExamController() {
    return activeExamController;
}

export function destroyHalamanUjian() {
    if (typeof examCleanup === 'function') {
        examCleanup();
        examCleanup = null;
    }

    activeExamController = null;
}
