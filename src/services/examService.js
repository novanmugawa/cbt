
import { getSupabase } from './supabase.js';

/**
 * Exam Service - CBT ASTS
 *
 * Semua operasi penting ujian dilakukan melalui Supabase
 * Edge Functions. Jawaban sementara tetap berada di IndexedDB.
 *
 * Edge Functions yang digunakan:
 * - exam-list
 * - exam-start
 * - exam-sync
 * - exam-submit
 */

const FUNCTIONS = {
    LIST: 'exam-list',
    START: 'exam-start',
    SYNC: 'exam-sync',
    SUBMIT: 'exam-submit'
};

const HEARTBEAT_INTERVAL = 20_000;

/**
 * Memanggil Supabase Edge Function.
 */
async function callFunction(functionName, payload = {}) {
    const supabase = getSupabase();

    const { data, error } = await supabase.functions.invoke(
        functionName,
        {
            body: payload
        }
    );

    if (error) {
        let serverMessage = '';
        const response = error.context;

        // Supabase FunctionsHttpError menyimpan respons HTTP asli
        // pada error.context. Baca body agar pesan validasi server
        // (misalnya token salah) dapat ditampilkan kepada peserta.
        if (response && typeof response.clone === 'function') {
            try {
                const body = await response.clone().json();
                serverMessage = body?.message ||
                    body?.error ||
                    body?.data?.message ||
                    '';
            } catch {
                try {
                    const rawBody = await response.clone().text();
                    if (rawBody) {
                        const body = JSON.parse(rawBody);
                        serverMessage = body?.message ||
                            body?.error ||
                            body?.data?.message ||
                            '';
                    }
                } catch {
                    // Gunakan pesan aman di bawah jika body bukan JSON.
                }
            }
        }

        const combinedMessage = String(serverMessage || error.message || '');
        const normalizedMessage = combinedMessage.toLowerCase();
        if (
            normalizedMessage.includes('token') &&
            (normalizedMessage.includes('tidak sesuai') ||
                normalizedMessage.includes('salah') ||
                normalizedMessage.includes('invalid'))
        ) {
            throw new Error('Token ujian salah. Periksa kembali token dari pengawas.');
        }
        if (normalizedMessage.includes('token') &&
            normalizedMessage.includes('wajib')) {
            throw new Error('Token ujian wajib diisi. Masukkan token dari pengawas.');
        }

        throw new Error(
            serverMessage ||
            (functionName === FUNCTIONS.START
                ? 'Ujian belum dapat dimulai. Periksa token, jadwal, dan penugasan ujian, lalu coba kembali.'
                : error.message || `Gagal menjalankan ${functionName}.`)
        );
    }

    if (data?.success === false) {
        throw new Error(
            data.message || 'Permintaan tidak dapat diproses.'
        );
    }

    // Sebagian Edge Function memakai successResponse() yang
    // membungkus hasil di properti data. Normalisasi agar service
    // selalu menerima isi respons dengan bentuk yang sama.
    if (data?.data && typeof data.data === 'object') {
        // Pertahankan properti yang berada di level teratas jika tersedia;
        // jika tidak, gunakan nilai dari payload data.
        return {
            ...data.data,
            success: data.success ?? data.data.success,
            message: data.message ?? data.data.message,
            timestamp: data.timestamp ?? data.data.timestamp,
            submitted: data.submitted ?? data.data.submitted,
            submittedAt: data.submittedAt ?? data.data.submittedAt,
            result: data.result ?? data.data.result
        };
    }

    return data;
}

/**
 * Mengambil daftar ujian peserta yang sedang login.
 *
 * Backend harus memverifikasi identitas peserta dan
 * hanya mengembalikan ujian yang ditugaskan kepadanya.
 */
export async function getStudentDashboardData() {
    const data = await callFunction(FUNCTIONS.LIST);

    console.log('[CBT DEBUG] Data ujian dari server:', data.exams);

    return {
        exams: Array.isArray(data.exams) ? data.exams : [],
        results: Array.isArray(data.results) ? data.results : [],
        student: data.student || null
    };
}

export async function getExamResultDetail(sessionId) {
    if (!sessionId) {
        throw new Error('ID sesi hasil wajib diisi.');
    }

    const data = await callFunction(FUNCTIONS.LIST, {
        resultSessionId: sessionId
    });

    if (!data.result) {
        throw new Error('Detail hasil ujian tidak ditemukan.');
    }

    return data.result;
}

export async function getAvailableExams() {
    const data = await getStudentDashboardData();
    return data.exams;
}

/**
 * Mengambil detail ujian berdasarkan ID.
 */
export async function getExamDetail(examId) {
    if (!examId) {
        throw new Error('ID ujian wajib diisi.');
    }

    const data = await callFunction(FUNCTIONS.LIST, {
        examId
    });

    if (!data.exam) {
        throw new Error('Data ujian tidak ditemukan.');
    }

    return data.exam;
}

/**
 * Memulai ujian.
 *
 * Backend bertanggung jawab untuk:
 * - Memeriksa akun peserta.
 * - Memeriksa token ujian.
 * - Memeriksa jadwal dan penugasan.
 * - Membuat atau memulihkan sesi ujian.
 * - Mengacak urutan soal dan pilihan jawaban.
 * - Mengirim soal tanpa kunci jawaban.
 */
export async function startExam({
    examId,
    token = '',
    clientMetadata = {}
}) {
    if (!examId) {
        throw new Error('Ujian belum dipilih.');
    }

    const data = await callFunction(FUNCTIONS.START, {
        examId,
        token,
        clientMetadata
    });

    if (!data.session?.id) {
        throw new Error('Server tidak mengembalikan sesi ujian.');
    }

    return {
        session: data.session,
        exam: data.exam || null,
        questions: data.questions || [],
        resumed: Boolean(data.resumed)
    };
}

/**
 * Mengirim heartbeat setiap 20 detik.
 *
 * Tidak mengirim jawaban peserta.
 * Jawaban sementara tetap disimpan di IndexedDB.
 */
export async function syncExamStatus({
    sessionId,
    clientMetadata = {}
}) {
    if (!sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    return callFunction(FUNCTIONS.SYNC, {
        sessionId,
        metadata: {
            platform: clientMetadata.platform ?? 'unknown',
            browser: clientMetadata.browser ?? 'unknown',
            online: clientMetadata.online ?? navigator.onLine
        }
    });
}

/**
 * Mengirim seluruh jawaban akhir peserta.
 *
 * answers diharapkan berupa array:
 * [
 *   {
 *     questionId: 'uuid',
 *     answerData: { selected_option_id: 'uuid' },
 *     isDoubtful: false
 *   }
 * ]
 *
 * Backend harus memvalidasi kepemilikan sesi, daftar soal,
 * batas waktu, status ujian, dan format setiap jawaban.
 */
export async function submitExam({
    sessionId,
    answers
}) {
    if (!sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    if (!Array.isArray(answers)) {
        throw new Error('Format jawaban tidak valid.');
    }

    const normalizedAnswers = answers
        .map((answer) => {
            const questionId = answer?.questionId ?? answer?.question_id;
            if (!questionId) {
                throw new Error('Ditemukan jawaban tanpa ID soal.');
            }

            let answerData = answer.answerData ?? answer.answer ?? null;

            // HalamanUjian menyimpan pilihan PG sebagai UUID string
            // dan jawaban esai sebagai teks biasa.
            if (typeof answerData === 'string') {
                const value = answerData.trim();

                if (!value) {
                    return null; // Soal belum dijawab.
                }

                const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
                    .test(value);

                answerData = isUuid
                    ? { selected_option_id: value }
                    : { text: value };
            }

            if (answerData === null || answerData === undefined) {
                return null;
            }

            if (typeof answerData !== 'object' || Array.isArray(answerData)) {
                throw new Error('Format isi jawaban tidak valid.');
            }

            // Kontrak API Edge Function menggunakan answerData,
            // sedangkan RPC submit_exam_answers_atomic menggunakan answer.
            // Kirim kedua representasi agar jalur manual dan otomatis
            // memproses isi jawaban yang sama.
            let rpcAnswer = null;

            if (answerData.selected_option_id) {
                rpcAnswer = {
                    optionId: answerData.selected_option_id
                };
            } else if (typeof answerData.text === 'string') {
                rpcAnswer = {
                    text: answerData.text
                };
            } else {
                throw new Error('Isi jawaban tidak dikenali.');
            }

            return {
                questionId,
                answerData,
                answer: rpcAnswer,
                isDoubtful: Boolean(answer.isDoubtful)
            };
        })
        .filter(Boolean);

    const data = await callFunction(FUNCTIONS.SUBMIT, {
        sessionId,
        answers: normalizedAnswers
    });

    if (data?.success === false || data?.submitted !== true) {
        throw new Error(
            data.message || 'Jawaban belum berhasil diserahkan.'
        );
    }

    return {
        submitted: true,
        result: data.result || null,
        submittedAt: data.submittedAt || null
    };
}

/**
 * Mengambil status sesi ujian.
 */
export async function getExamSessionStatus(sessionId) {
    if (!sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    const data = await callFunction(FUNCTIONS.SYNC, {
        sessionId,
        action: 'status'
    });

    return data.session || null;
}

/**
 * Membuat pengelola heartbeat otomatis.
 *
 * Contoh penggunaan:
 *
 * const heartbeat = createExamHeartbeat(sessionId);
 * heartbeat.start();
 *
 * Ketika ujian selesai:
 * heartbeat.stop();
 */
export function createExamHeartbeat(
    sessionId,
    {
        interval = HEARTBEAT_INTERVAL,
        getMetadata = () => ({}),
        getViolations = () => []
    } = {}
) {
    if (!sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    let timer = null;
    let running = false;
    let syncing = false;

    async function sendHeartbeat() {
        if (!running || syncing) {
            return;
        }

        syncing = true;

        try {
            await syncExamStatus({
                sessionId,
                clientMetadata: getMetadata(),
                violations: getViolations()
            });
        } finally {
            syncing = false;
        }
    }

    return {
        start() {
            if (running) return;

            running = true;

            // Kirim heartbeat pertama tanpa menunggu 20 detik.
            void sendHeartbeat();

            timer = setInterval(
                sendHeartbeat,
                interval
            );
        },

        stop() {
            running = false;

            if (timer !== null) {
                clearInterval(timer);
                timer = null;
            }
        },

        isRunning() {
            return running;
        }
    };
}
