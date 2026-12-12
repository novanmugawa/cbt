import { enterFullscreen, isFullscreen, isFullscreenSupported } from '../../utils/fullscreen.js';


let examCleanup = null;
let activeExamController = null;

const DATABASE_NAME = 'CBT_ASTS_DATABASE';
// Naikkan versi agar object store tersedia meskipun database lama pernah dibuat.
const DATABASE_VERSION = 2;

function escapeHTML(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

function openExamDatabase() {
    return new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) {
            reject(new Error('Browser tidak mendukung IndexedDB.'));
            return;
        }

        const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;

            if (!db.objectStoreNames.contains('exam_answers')) {
                const store = db.createObjectStore('exam_answers', {
                    keyPath: 'id'
                });
                store.createIndex('sessionId', 'sessionId', { unique: false });
                store.createIndex('questionId', 'questionId', { unique: false });
            } else {
                const transaction = event.target.transaction;
                const store = transaction.objectStore('exam_answers');

                if (!store.indexNames.contains('sessionId')) {
                    store.createIndex('sessionId', 'sessionId', { unique: false });
                }
                if (!store.indexNames.contains('questionId')) {
                    store.createIndex('questionId', 'questionId', { unique: false });
                }
            }
        };

        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => db.close();
            resolve(db);
        };
        request.onerror = () => reject(
            request.error || new Error('Gagal membuka database lokal.')
        );
        request.onblocked = () => reject(
            new Error('Database lokal sedang digunakan oleh tab lain.')
        );
    });
}

/**
 * Menyimpan jawaban ke IndexedDB.
 * Jawaban tidak dikirim ke Supabase pada setiap perubahan.
 */
async function saveLocalAnswer(sessionId, questionId, answer) {
    const db = await openExamDatabase();

    try {
        if (!db.objectStoreNames.contains('exam_answers')) {
            throw new Error('Object store exam_answers belum tersedia.');
        }

        return await new Promise((resolve, reject) => {
            const transaction = db.transaction('exam_answers', 'readwrite');
            const store = transaction.objectStore('exam_answers');

            const record = {
                id: `${sessionId}_${questionId}`,
                sessionId,
                questionId,
                answer,
                updatedAt: new Date().toISOString(),
                submitted: false
            };

            store.put(record);

            transaction.oncomplete = () => resolve(true);
            transaction.onerror = () => reject(
                transaction.error || new Error('Gagal menyimpan jawaban.')
            );
            transaction.onabort = () => reject(
                transaction.error || new Error('Penyimpanan dibatalkan.')
            );
        });
    } finally {
        db.close();
    }
}

async function loadLocalAnswers(sessionId) {
    const db = await openExamDatabase();

    try {
        if (!db.objectStoreNames.contains('exam_answers')) return [];

        return await new Promise((resolve, reject) => {
            const transaction = db.transaction('exam_answers', 'readonly');
            const store = transaction.objectStore('exam_answers');

            let request;

            if (store.indexNames.contains('sessionId')) {
                request = store.index('sessionId').getAll(sessionId);
            } else {
                request = store.getAll();
            }

            request.onsuccess = () => {
                const records = (request.result || []).filter(
                    (record) => record.sessionId === sessionId
                );
                resolve(records);
            };

            request.onerror = () => reject(
                request.error || new Error('Gagal membaca jawaban lokal.')
            );
        });
    } finally {
        db.close();
    }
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

    return Date.now() + durationMinutes * 60 * 1000;
}

function getAnswerCount(questions, answers) {
    return questions.filter((question) => {
        const answer = answers[question.id];

        if (Array.isArray(answer)) return answer.length > 0;
        return String(answer ?? '').trim().length > 0;
    }).length;
}

function renderQuestionMedia(media) {
    if (!media) return '';

    const url = typeof media === 'string'
        ? media
        : media.url || media.signed_url || media.publicUrl;

    if (!url) return '';

    const safeUrl = escapeHTML(url);

    return `
        <div class="exam-question-media">
            <img src="${safeUrl}" alt="Media soal" loading="lazy">
        </div>
    `;
}

function renderOptionMedia(media) {
    if (!media) return '';

    const url = typeof media === 'string'
        ? media
        : media.url || media.signed_url || media.publicUrl;

    if (!url) return '';

    return `
        <img
            class="exam-option-media"
            src="${escapeHTML(url)}"
            alt="Media pilihan jawaban"
            loading="lazy"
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
                <span class="exam-option-label">
                    ${escapeHTML(option.label)}
                </span>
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
        <div class="exam-options">
            ${options || '<p class="exam-no-options">Pilihan jawaban belum tersedia.</p>'}
        </div>
    `;
}

function renderQuestionNavigation(questions, answers, currentIndex) {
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
                "
                data-question-index="${index}"
                aria-label="Soal nomor ${index + 1}"
                aria-current="${current ? 'true' : 'false'}"
            >
                ${index + 1}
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
    let answers = {};
    let isSubmitting = false;
    let isExpired = false;
    let violationCount = Number(session.violation_count || 0);
    let lastViolationAt = 0;
    let saveQueue = Promise.resolve();
    const saveFailures = new Map();
    let timerInterval = null;
    let heartbeatInterval = null;
    let monitorStarted = false;
    let examRuntimeStarted = false;
    let fullscreenWasActive = isFullscreen();
    let fullscreenChangeHandler = null;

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
        const savedRecords = await loadLocalAnswers(sessionId);

        savedRecords.forEach((record) => {
            const validQuestion = normalizedQuestions.some(
                (question) => question.id === record.questionId
            );

            if (validQuestion && !record.submitted) {
                answers[record.questionId] = record.answer;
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
                style="position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.96);display:flex;align-items:center;justify-content:center;padding:24px;color:#fff;text-align:center;"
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
                    <strong id="exam-timer">--:--:--</strong>
                </div>
            </header>

            <div class="cbt-exam-statusbar">
                <div class="exam-save-status" id="exam-save-status">
                    <span class="save-status-dot"></span>
                    Jawaban tersimpan di perangkat
                </div>
                <div class="exam-connection-status" id="exam-connection-status">
                    Memeriksa koneksi...
                </div>
            </div>

            <div class="cbt-exam-layout">

                <main class="cbt-exam-main">

                    <div class="cbt-question-top">
                        <div>
                            <span class="cbt-question-label">LEMBAR SOAL</span>
                            <h1 id="exam-question-heading">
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
                                ></div>
                            </div>
                            <div class="cbt-progress-text">
                                <strong id="exam-answered-count">0</strong>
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
                            <span id="exam-violation-count">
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

        navigation.innerHTML = renderQuestionNavigation(
            normalizedQuestions,
            answers,
            currentIndex
        );
    }

    function updateNavigationButtons() {
        $('#exam-previous').disabled = currentIndex === 0;
        $('#exam-next').disabled =
            currentIndex === normalizedQuestions.length - 1;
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

    function queueAnswerSave(questionId, answer) {
        setSaveStatus('Menyimpan jawaban...', 'saving');

        const task = saveQueue.then(() =>
            saveLocalAnswer(sessionId, questionId, answer)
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

    function recordViolation(reason) {
        const now = Date.now();

        if (now - lastViolationAt < 1500) return;

        lastViolationAt = now;
        violationCount += 1;

        violationDisplay.textContent =
            `Pelanggaran: ${violationCount}/${violationLimit}`;

        try {
            Promise.resolve(onViolation({
                sessionId,
                reason,
                count: violationCount,
                limit: violationLimit,
                occurredAt: new Date().toISOString()
            })).then((result) => {
                const serverResult = result?.data || result?.result || {};
                if (serverResult.status === 'locked' || serverResult.status === 'cancelled' ||
                    serverResult.action_taken === 'locked' || serverResult.action_taken === 'terminated') {
                    setSaveStatus('Sesi ujian dikunci oleh sistem. Hubungi proktor.', 'error');
                    questionCard.querySelectorAll('input, textarea, button').forEach(element => {
                        element.disabled = true;
                    });
                    if (timerInterval) window.clearInterval(timerInterval);
                    if (heartbeatInterval) window.clearInterval(heartbeatInterval);
                }
            }).catch((error) => {
                console.error('Pengiriman pelanggaran gagal:', error);
            });
        } catch (error) {
            console.error('Callback pelanggaran gagal:', error);
        }

        if (violationCount >= violationLimit) {
            setSaveStatus(
                'Batas pelanggaran tercapai. Sesi menunggu tindakan proktor.',
                'error'
            );
        }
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
            fullscreenError.textContent = 'Anda keluar dari layar penuh. Aktifkan kembali untuk melanjutkan ujian.';
        } else if (active) {
            fullscreenGate.hidden = true;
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
        try {
            await onHeartbeat({
                sessionId,
                currentQuestion: currentIndex + 1,
                answeredCount: getAnswerCount(normalizedQuestions, answers),
                violationCount,
                online: navigator.onLine,
                timestamp: new Date().toISOString()
            });
        } catch (error) {
            console.error('Heartbeat gagal:', error);
        }
    }

    function updateTimer() {
        const remaining = Math.max(
            0,
            Math.ceil((deadline - Date.now()) / 1000)
        );

        timerElement.textContent = formatRemainingTime(remaining);

        timerElement.classList.toggle('warning', remaining <= 300);
        timerElement.classList.toggle('danger', remaining <= 60);

        if (remaining <= 0 && !isExpired) {
            isExpired = true;
            setSaveStatus('Waktu ujian telah berakhir', 'error');
            submitExam(true);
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
            await saveQueue;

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

            setSaveStatus('Jawaban berhasil dikirim', 'saved');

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

    function handleSubmitButton() {
        showSubmitDialog(false);
    }

    function handleDialogCancel() {
        $('#exam-submit-dialog').hidden = true;
    }

    async function handleDialogConfirm() {
        await confirmSubmit();
    }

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
    $('#exam-submit-button').addEventListener('click', handleSubmitButton);

    $('#exam-dialog-cancel').addEventListener('click', handleDialogCancel);
    $('#exam-dialog-confirm').addEventListener('click', handleDialogConfirm);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeunload', handleBeforeUnload);

    updateConnectionStatus();
    renderCurrentQuestion();
    updateTimer();

    if (exam.fullscreen_required) {
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        fullscreenChangeHandler = handleFullscreenChange;

        if (!isFullscreen()) {
            fullscreenGate.hidden = false;
            if (!isFullscreenSupported()) {
                fullscreenButton.disabled = true;
                fullscreenError.textContent = 'Browser ini tidak mendukung fullscreen. Hubungi proktor untuk bantuan.';
            } else {
                fullscreenButton.addEventListener('click', handleEnterFullscreen);
            }
        } else {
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
        $('#exam-submit-button')?.removeEventListener('click', handleSubmitButton);

        $('#exam-dialog-cancel')?.removeEventListener('click', handleDialogCancel);
        $('#exam-dialog-confirm')?.removeEventListener('click', handleDialogConfirm);
        fullscreenButton?.removeEventListener('click', handleEnterFullscreen);
        if (fullscreenChangeHandler) {
            document.removeEventListener('fullscreenchange', fullscreenChangeHandler);
            fullscreenChangeHandler = null;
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
