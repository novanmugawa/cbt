
/**
 * Shuffle Utilities - CBT ASTS
 *
 * Fungsi pengacakan soal dan pilihan jawaban.
 *
 * Catatan:
 * Pengacakan utama dilakukan oleh backend.
 * Frontend menggunakan hasil urutan dari server.
 */

/**
 * Mengacak array menggunakan Fisher-Yates.
 *
 * Array asli tidak diubah.
 */
export function shuffleArray(items) {
    if (!Array.isArray(items)) {
        throw new Error('Data yang akan diacak harus berupa array.');
    }

    const result = [...items];

    for (let i = result.length - 1; i > 0; i--) {
        const randomIndex = Math.floor(
            Math.random() * (i + 1)
        );

        [result[i], result[randomIndex]] = [
            result[randomIndex],
            result[i]
        ];
    }

    return result;
}

/**
 * Mengacak soal.
 */
export function shuffleQuestions(questions) {
    return shuffleArray(questions);
}

/**
 * Mengacak pilihan jawaban dalam satu soal.
 */
export function shuffleOptions(options) {
    return shuffleArray(options);
}

/**
 * Mengacak pilihan jawaban untuk setiap soal.
 */
export function shuffleAllQuestionOptions(questions) {
    if (!Array.isArray(questions)) {
        throw new Error('Daftar soal tidak valid.');
    }

    return questions.map(question => ({
        ...question,
        options: Array.isArray(question.options)
            ? shuffleArray(question.options)
            : []
    }));
}

/**
 * Mengacak soal dan pilihan jawaban sekaligus.
 *
 * Gunakan hanya untuk data yang memang boleh diacak
 * di sisi frontend.
 */
export function shuffleExamData(questions, {
    shuffleQuestionOrder = true,
    shuffleOptionOrder = true
} = {}) {
    if (!Array.isArray(questions)) {
        throw new Error('Daftar soal tidak valid.');
    }

    let result = questions.map(question => ({
        ...question,
        options: Array.isArray(question.options)
            ? [...question.options]
            : []
    }));

    if (shuffleOptionOrder) {
        result = result.map(question => ({
            ...question,
            options: shuffleArray(question.options)
        }));
    }

    if (shuffleQuestionOrder) {
        result = shuffleArray(result);
    }

    return result;
}

/**
 * Mengurutkan soal berdasarkan urutan yang diberikan server.
 *
 * questionOrder:
 * [
 *   { question_id: 'id-1', question_position: 1 },
 *   { question_id: 'id-2', question_position: 2 }
 * ]
 */
export function applyQuestionOrder(questions, questionOrder) {
    if (
        !Array.isArray(questions) ||
        !Array.isArray(questionOrder)
    ) {
        throw new Error('Data urutan soal tidak valid.');
    }

    const questionMap = new Map(
        questions.map(question => [
            String(question.id),
            question
        ])
    );

    return [...questionOrder]
        .sort(
            (a, b) =>
                a.question_position - b.question_position
        )
        .map(item => questionMap.get(
            String(item.question_id)
        ))
        .filter(Boolean);
}

/**
 * Mengurutkan pilihan jawaban berdasarkan urutan server.
 *
 * optionOrder:
 * [
 *   {
 *     question_id: 'id-soal',
 *     option_id: 'id-opsi',
 *     option_position: 1
 *   }
 * ]
 */
export function applyOptionOrder(options, optionOrder) {
    if (
        !Array.isArray(options) ||
        !Array.isArray(optionOrder)
    ) {
        throw new Error('Data urutan pilihan tidak valid.');
    }

    const optionMap = new Map(
        options.map(option => [
            String(option.id),
            option
        ])
    );

    return [...optionOrder]
        .sort(
            (a, b) =>
                a.option_position - b.option_position
        )
        .map(item => optionMap.get(
            String(item.option_id)
        ))
        .filter(Boolean);
}

/**
 * Mengurutkan seluruh pilihan berdasarkan data server.
 */
export function applyAllOptionOrders(questions, optionOrders) {
    if (
        !Array.isArray(questions) ||
        !Array.isArray(optionOrders)
    ) {
        throw new Error('Data soal atau urutan pilihan tidak valid.');
    }

    return questions.map(question => {
        const relatedOrders = optionOrders.filter(
            item =>
                String(item.question_id) ===
                String(question.id)
        );

        return {
            ...question,
            options: applyOptionOrder(
                question.options || [],
                relatedOrders
            )
        };
    });
}

/**
 * Menghasilkan label pilihan berdasarkan posisi.
 *
 * Contoh:
 * 0 = A
 * 1 = B
 * 2 = C
 */
export function getOptionLabel(index) {
    const labels = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= labels.length
    ) {
        throw new Error('Posisi pilihan jawaban tidak valid.');
    }

    return labels[index];
}

/**
 * Memberi label A, B, C, D, E pada pilihan.
 */
export function addOptionLabels(options) {
    if (!Array.isArray(options)) {
        throw new Error('Daftar pilihan tidak valid.');
    }

    return options.map((option, index) => ({
        ...option,
        displayLabel: getOptionLabel(index)
    }));
}

/**
 * Menghitung jumlah soal.
 */
export function getQuestionCount(questions) {
    if (!Array.isArray(questions)) {
        return 0;
    }

    return questions.length;
}

/**
 * Memeriksa apakah dua urutan sama.
 */
export function isSameOrder(first, second) {
    if (
        !Array.isArray(first) ||
        !Array.isArray(second)
    ) {
        return false;
    }

    if (first.length !== second.length) {
        return false;
    }

    return first.every(
        (item, index) =>
            String(item) === String(second[index])
    );
}
