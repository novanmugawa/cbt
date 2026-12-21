
/**
 * Komponen Navigasi Soal CBT ASTS
 *
 * Fitur:
 * - Menampilkan nomor seluruh soal.
 * - Menandai soal yang sudah dijawab.
 * - Menandai soal yang belum dijawab.
 * - Menandai soal yang sedang aktif.
 * - Menampilkan progres pengerjaan.
 * - Mendukung soal pilihan ganda dan esai.
 */

function escapeHTML(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

function hasAnswer(answer) {
    if (answer === null || answer === undefined) return false;

    if (Array.isArray(answer)) {
        return answer.length > 0;
    }

    if (typeof answer === 'object') {
        return Object.keys(answer).length > 0;
    }

    return String(answer).trim().length > 0;
}

function getAnsweredCount(questions, answers) {
    return questions.filter((question) =>
        hasAnswer(answers[question.id])
    ).length;
}

function getQuestionType(question) {
    const type = String(
        question.question_type || question.type || 'mcq'
    ).toLowerCase();

    return ['essay', 'short_answer', 'long_answer'].includes(type)
        ? 'essay'
        : 'mcq';
}

function getQuestionStatus(question, answers, currentIndex, index) {
    return {
        answered: hasAnswer(answers[question.id]),
        current: index === currentIndex,
        type: getQuestionType(question)
    };
}

/**
 * Membuat navigasi soal pada elemen target.
 *
 * @param {HTMLElement} target Elemen tempat navigasi ditampilkan.
 * @param {Object} options Konfigurasi navigasi.
 * @param {Array} options.questions Daftar soal.
 * @param {Object} options.answers Jawaban peserta berdasarkan ID soal.
 * @param {number} options.currentIndex Indeks soal aktif, dimulai dari 0.
 * @param {Function} options.onSelect Callback ketika nomor dipilih.
 *
 * @returns {Object} Controller untuk memperbarui dan menghancurkan navigasi.
 */
export function renderNavigasiSoal(
    target,
    {
        questions = [],
        answers = {},
        currentIndex = 0,
        onSelect = () => {}
    } = {}
) {
    if (!target) {
        throw new Error('Elemen navigasi soal tidak ditemukan.');
    }

    if (!Array.isArray(questions)) {
        throw new Error('Daftar soal harus berupa array.');
    }

    let currentQuestions = [...questions];
    let currentAnswers = { ...answers };
    let activeIndex = Number(currentIndex) || 0;
    let destroyed = false;

    target.innerHTML = `
        <section class="cbt-question-navigation-component">

            <div class="cbt-navigation-component-header">
                <div>
                    <h3>Navigasi Soal</h3>
                    <p>Pilih nomor untuk membuka soal</p>
                </div>

                <span
                    class="cbt-navigation-total"
                    id="navigation-total"
                >
                    ${currentQuestions.length} Soal
                </span>
            </div>

            <div class="cbt-navigation-summary">
                <div class="cbt-navigation-summary-top">
                    <strong id="navigation-answered">0</strong>
                    <span id="navigation-summary-text">
                        dari ${currentQuestions.length} soal dijawab
                    </span>
                </div>

                <div class="cbt-navigation-progress">
                    <div
                        class="cbt-navigation-progress-fill"
                        id="navigation-progress-fill"
                    ></div>
                </div>

                <div class="cbt-navigation-summary-bottom">
                    <span>
                        Belum dijawab:
                        <strong id="navigation-unanswered">
                            ${currentQuestions.length}
                        </strong>
                    </span>
                    <span>
                        Total:
                        <strong>${currentQuestions.length}</strong>
                    </span>
                </div>
            </div>

            <div
                class="cbt-question-navigation"
                id="navigation-question-list"
                aria-label="Daftar nomor soal"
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

        </section>
    `;

    const questionList = target.querySelector(
        '#navigation-question-list'
    );

    const answeredElement = target.querySelector(
        '#navigation-answered'
    );

    const unansweredElement = target.querySelector(
        '#navigation-unanswered'
    );

    const progressFill = target.querySelector(
        '#navigation-progress-fill'
    );

    const summaryText = target.querySelector(
        '#navigation-summary-text'
    );

    const totalElement = target.querySelector(
        '#navigation-total'
    );

    function render() {
        if (destroyed) return;

        const total = currentQuestions.length;
        const answered = getAnsweredCount(
            currentQuestions,
            currentAnswers
        );

        const unanswered = total - answered;
        const percentage = total > 0
            ? (answered / total) * 100
            : 0;

        answeredElement.textContent = String(answered);
        unansweredElement.textContent = String(unanswered);
        summaryText.textContent = `dari ${total} soal dijawab`;
        totalElement.textContent = `${total} Soal`;
        progressFill.style.width = `${percentage}%`;

        questionList.innerHTML = currentQuestions.map(
            (question, index) => {
                const status = getQuestionStatus(
                    question,
                    currentAnswers,
                    activeIndex,
                    index
                );

                const classes = [
                    'exam-nav-number',
                    status.answered ? 'answered' : 'unanswered',
                    status.current ? 'current' : '',
                    `navigation-type-${status.type}`
                ].filter(Boolean).join(' ');

                const label = status.answered
                    ? `Soal ${index + 1}, sudah dijawab`
                    : `Soal ${index + 1}, belum dijawab`;

                return `
                    <button
                        type="button"
                        class="${classes}"
                        data-question-index="${index}"
                        aria-label="${escapeHTML(label)}"
                        aria-current="${status.current ? 'true' : 'false'}"
                        title="${escapeHTML(label)}"
                    >
                        ${index + 1}
                    </button>
                `;
            }
        ).join('');
    }

    function handleClick(event) {
        const button = event.target.closest(
            '[data-question-index]'
        );

        if (!button || !questionList.contains(button)) return;

        const index = Number(button.dataset.questionIndex);

        if (
            !Number.isInteger(index) ||
            index < 0 ||
            index >= currentQuestions.length
        ) {
            return;
        }

        activeIndex = index;

        render();

        onSelect({
            index,
            question: currentQuestions[index],
            questionNumber: index + 1
        });
    }

    questionList.addEventListener('click', handleClick);

    render();

    return {
        /**
         * Memperbarui indeks soal aktif.
         */
        setCurrentIndex(index) {
            if (!Number.isInteger(index)) return;

            if (index < 0 || index >= currentQuestions.length) return;

            activeIndex = index;
            render();
        },

        /**
         * Memperbarui jawaban peserta.
         */
        setAnswers(newAnswers = {}) {
            currentAnswers = { ...newAnswers };
            render();
        },

        /**
         * Memperbarui satu jawaban.
         */
        updateAnswer(questionId, answer) {
            currentAnswers[questionId] = answer;
            render();
        },

        /**
         * Menghapus jawaban suatu soal.
         */
        clearAnswer(questionId) {
            delete currentAnswers[questionId];
            render();
        },

        /**
         * Mengganti daftar soal.
         */
        setQuestions(newQuestions = []) {
            if (!Array.isArray(newQuestions)) return;

            currentQuestions = [...newQuestions];

            if (activeIndex >= currentQuestions.length) {
                activeIndex = Math.max(
                    0,
                    currentQuestions.length - 1
                );
            }

            render();
        },

        /**
         * Mengambil ringkasan progres.
         */
        getProgress() {
            const total = currentQuestions.length;
            const answered = getAnsweredCount(
                currentQuestions,
                currentAnswers
            );

            return {
                total,
                answered,
                unanswered: total - answered,
                percentage: total > 0
                    ? Math.round((answered / total) * 100)
                    : 0
            };
        },

        /**
         * Mengambil nomor soal aktif.
         */
        getCurrentIndex() {
            return activeIndex;
        },

        /**
         * Menghapus event listener dan tampilan.
         */
        destroy() {
            if (destroyed) return;

            destroyed = true;
            questionList.removeEventListener('click', handleClick);
            target.innerHTML = '';
        }
    };
}

/**
 * Membuat navigasi sederhana tanpa ringkasan progres.
 * Dapat digunakan pada tampilan yang lebih kecil.
 */
export function createNavigasiSoal(target, options = {}) {
    return renderNavigasiSoal(target, options);
}
