
/**
 * IndexedDB Service - CBT ASTS
 *
 * Penyimpanan lokal untuk:
 * - Data sesi ujian
 * - Daftar soal
 * - Jawaban peserta
 * - Status keraguan soal
 * - Waktu ujian
 * - Antrean pengiriman jawaban
 *
 * Jawaban tidak dikirim ke Supabase setiap kali berubah.
 */

const DB_NAME = 'CBT_ASTS_DATABASE';
const DB_VERSION = 4;

const STORES = {
    SESSIONS: 'exam_sessions',
    QUESTIONS: 'exam_questions',
    QUESTION_SNAPSHOTS: 'exam_question_snapshots',
    ANSWERS: 'exam_answers',
    SETTINGS: 'exam_settings'
};

let databasePromise = null;

/**
 * Membuka database IndexedDB.
 */
export function openDatabase() {
    if (databasePromise) {
        return databasePromise;
    }

    databasePromise = new Promise((resolve, reject) => {
        if (!window.indexedDB) {
            reject(
                new Error('Browser tidak mendukung IndexedDB.')
            );
            databasePromise = null;
            return;
        }

        const request = window.indexedDB.open(
            DB_NAME,
            DB_VERSION
        );

        request.onupgradeneeded = (event) => {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(STORES.SESSIONS)) {
                db.createObjectStore(STORES.SESSIONS, {
                    keyPath: 'sessionId'
                });
            }

            if (!db.objectStoreNames.contains(STORES.QUESTIONS)) {
                const questionStore = db.createObjectStore(
                    STORES.QUESTIONS,
                    {
                        keyPath: 'id'
                    }
                );

            }

            // Pastikan index tersedia juga pada database lama.
            const questionStore = request.transaction.objectStore(STORES.QUESTIONS);
            if (!questionStore.indexNames.contains('sessionId')) {
                questionStore.createIndex(
                    'sessionId',
                    'sessionId',
                    { unique: false }
                );
            }

            if (!db.objectStoreNames.contains(STORES.ANSWERS)) {
                const answerStore = db.createObjectStore(
                    STORES.ANSWERS,
                    {
                        keyPath: 'id'
                    }
                );

            }

            // Tambahkan index yang belum ada tanpa menghapus jawaban lama.
            const answerStore = request.transaction.objectStore(STORES.ANSWERS);
            if (!answerStore.indexNames.contains('sessionId')) {
                answerStore.createIndex(
                    'sessionId',
                    'sessionId',
                    { unique: false }
                );
            }

            if (!answerStore.indexNames.contains('questionId')) {
                answerStore.createIndex(
                    'questionId',
                    'questionId',
                    { unique: false }
                );
            }

            // Snapshot soal memakai composite key agar ID soal yang sama
            // pada sesi berbeda tidak saling menimpa. Store lama dipertahankan
            // agar upgrade tidak menghapus data lokal peserta.
            if (!db.objectStoreNames.contains(STORES.QUESTION_SNAPSHOTS)) {
                const snapshotStore = db.createObjectStore(
                    STORES.QUESTION_SNAPSHOTS,
                    { keyPath: ['sessionId', 'id'] }
                );
                snapshotStore.createIndex('sessionId', 'sessionId', { unique: false });
            }

            if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
                db.createObjectStore(STORES.SETTINGS, {
                    keyPath: 'key'
                });
            }
        };

        request.onsuccess = () => {
            const db = request.result;

            db.onversionchange = () => {
                db.close();
                databasePromise = null;
            };

            resolve(db);
        };

        request.onerror = () => {
            databasePromise = null;

            reject(
                request.error ||
                new Error('Gagal membuka database lokal.')
            );
        };

        request.onblocked = () => {
            console.warn(
                'Pembukaan database terhambat oleh tab lain.'
            );
        };
    });

    return databasePromise;
}

/**
 * Fungsi umum untuk menyimpan data.
 */
async function putData(storeName, value) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            storeName,
            'readwrite'
        );

        const store = transaction.objectStore(storeName);
        const request = store.put(value);
        let savedKey;

        request.onsuccess = () => {
            savedKey = request.result;
        };

        request.onerror = () => {
            reject(
                request.error ||
                new Error('Gagal menyimpan data lokal.')
            );
        };

        transaction.oncomplete = () => resolve(savedKey);

        transaction.onerror = () => {
            reject(
                transaction.error ||
                new Error('Gagal menyelesaikan transaksi penyimpanan lokal.')
            );
        };

        transaction.onabort = () => {
            reject(
                transaction.error ||
                new Error('Penyimpanan lokal dibatalkan.')
            );
        };
    });
}

/**
 * Fungsi umum mengambil data berdasarkan key.
 */
async function getData(storeName, key) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            storeName,
            'readonly'
        );

        const request = transaction
            .objectStore(storeName)
            .get(key);

        request.onsuccess = () => {
            resolve(request.result || null);
        };

        request.onerror = () => {
            reject(
                request.error ||
                new Error('Gagal membaca data lokal.')
            );
        };
    });
}

/**
 * Mengambil seluruh data dari sebuah store.
 */
async function getAllData(storeName) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            storeName,
            'readonly'
        );

        const request = transaction
            .objectStore(storeName)
            .getAll();

        request.onsuccess = () => {
            resolve(request.result || []);
        };

        request.onerror = () => {
            reject(
                request.error ||
                new Error('Gagal membaca data lokal.')
            );
        };
    });
}

/**
 * Menghapus data berdasarkan key.
 */
async function deleteData(storeName, key) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            storeName,
            'readwrite'
        );

        const request = transaction
            .objectStore(storeName)
            .delete(key);

        request.onsuccess = () => resolve(true);

        request.onerror = () => {
            reject(
                request.error ||
                new Error('Gagal menghapus data lokal.')
            );
        };
    });
}

/**
 * Mengambil semua data berdasarkan sessionId.
 */
async function getDataBySession(storeName, sessionId) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            storeName,
            'readonly'
        );

        const store = transaction.objectStore(storeName);
        const index = store.index('sessionId');
        const request = index.getAll(sessionId);

        request.onsuccess = () => {
            resolve(request.result || []);
        };

        request.onerror = () => {
            reject(
                request.error ||
                new Error('Gagal mengambil data sesi.')
            );
        };
    });
}

/**
 * Menyimpan informasi sesi ujian.
 */
export async function saveExamSession(session) {
    if (!session?.sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    const value = {
        ...session,
        savedAt: new Date().toISOString()
    };

    return putData(STORES.SESSIONS, value);
}

/**
 * Mengambil informasi sesi ujian.
 */
export async function getExamSession(sessionId) {
    return getData(STORES.SESSIONS, sessionId);
}

/**
 * Menemukan sesi ujian lokal yang dapat dipulihkan oleh pemilik akun.
 * Hanya dipakai untuk pemulihan tampilan offline; server tetap wajib
 * memvalidasi sesi saat pengumpulan jawaban akhir.
 */
export async function getRecoverableExamSession(profileId) {
    if (!profileId) return null;

    const sessions = await getAllData(STORES.SESSIONS);
    const candidates = sessions
        .filter((session) =>
            session.profileId === profileId &&
            session.status === 'started' &&
            session.sessionId &&
            session.examSnapshot &&
            session.deadline_at &&
            Number.isFinite(Date.parse(session.deadline_at))
        )
        .sort((a, b) =>
            String(b.savedAt || '').localeCompare(String(a.savedAt || ''))
        );

    return candidates[0] || null;
}

/**
 * Menyimpan daftar soal untuk sesi tertentu.
 */
export async function saveExamQuestions(sessionId, questions) {
    if (!sessionId || !Array.isArray(questions)) {
        throw new Error('Data sesi atau soal tidak valid.');
    }

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            STORES.QUESTION_SNAPSHOTS,
            'readwrite'
        );

        const store = transaction.objectStore(STORES.QUESTION_SNAPSHOTS);
        const index = store.index('sessionId');
        const existingKeysRequest = index.getAllKeys(sessionId);

        existingKeysRequest.onsuccess = () => {
            // Hapus snapshot soal lama untuk sesi ini agar tidak ada
            // soal sisa jika daftar soal berubah saat sesi dipulihkan.
            for (const key of existingKeysRequest.result || []) {
                store.delete(key);
            }

            for (const question of questions) {
                if (!question.id) continue;

                store.put({
                    ...question,
                    sessionId,
                    savedAt: new Date().toISOString()
                });
            }
        };

        existingKeysRequest.onerror = () => {
            transaction.abort();
        };

        transaction.oncomplete = () => resolve(true);

        transaction.onerror = () => {
            reject(
                transaction.error ||
                new Error('Gagal menyimpan daftar soal.')
            );
        };

        transaction.onabort = () => {
            reject(
                transaction.error ||
                new Error('Penyimpanan soal dibatalkan.')
            );
        };
    });
}

/**
 * Mengambil daftar soal dari sesi tertentu.
 */
export async function getExamQuestions(sessionId) {
    return getDataBySession(STORES.QUESTION_SNAPSHOTS, sessionId);
}

/**
 * Menyimpan jawaban peserta.
 *
 * answerData dapat berisi:
 * - selectedOptionId
 * - essayText
 * - isDoubtful
 */
export async function saveAnswer({
    sessionId,
    questionId,
    answerData,
    isDoubtful = false
}) {
    if (!sessionId || !questionId) {
        throw new Error('ID sesi dan ID soal wajib diisi.');
    }

    if (
        answerData === undefined ||
        answerData === null
    ) {
        throw new Error('Data jawaban tidak boleh kosong.');
    }

    const id = `${sessionId}_${questionId}`;

    const answer = {
        id,
        sessionId,
        questionId,
        answerData,
        isDoubtful: Boolean(isDoubtful),
        savedAt: new Date().toISOString(),
        syncStatus: 'pending'
    };

    await putData(STORES.ANSWERS, answer);

    return answer;
}

/**
 * Mengambil jawaban satu soal.
 */
export async function getAnswer(sessionId, questionId) {
    if (!sessionId || !questionId) {
        return null;
    }

    const id = `${sessionId}_${questionId}`;

    return getData(STORES.ANSWERS, id);
}

/**
 * Mengambil seluruh jawaban sesi ujian.
 */
export async function getAllAnswers(sessionId) {
    if (!sessionId) {
        throw new Error('ID sesi ujian wajib diisi.');
    }

    return getDataBySession(STORES.ANSWERS, sessionId);
}

/**
 * Mengubah status jawaban setelah berhasil dikirim.
 */
export async function markAnswersAsSubmitted(sessionId) {
    const answers = await getAllAnswers(sessionId);

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            STORES.ANSWERS,
            'readwrite'
        );

        const store = transaction.objectStore(STORES.ANSWERS);

        for (const answer of answers) {
            store.put({
                ...answer,
                syncStatus: 'submitted',
                submittedAt: new Date().toISOString()
            });
        }

        transaction.oncomplete = () => resolve(true);

        transaction.onerror = () => {
            reject(
                transaction.error ||
                new Error('Gagal memperbarui status jawaban.')
            );
        };
    });
}

/**
 * Mengambil jawaban yang belum berhasil dikirim.
 */
export async function getPendingAnswers(sessionId) {
    const answers = await getAllAnswers(sessionId);

    return answers.filter(
        answer => answer.syncStatus !== 'submitted'
    );
}

/**
 * Menyimpan pengaturan lokal.
 */
export async function saveLocalSetting(key, value) {
    if (!key) {
        throw new Error('Nama pengaturan wajib diisi.');
    }

    return putData(STORES.SETTINGS, {
        key,
        value,
        savedAt: new Date().toISOString()
    });
}

/**
 * Mengambil pengaturan lokal.
 */
export async function getLocalSetting(key) {
    const setting = await getData(STORES.SETTINGS, key);

    return setting ? setting.value : null;
}

/**
 * Menghapus seluruh data satu sesi.
 *
 * Gunakan hanya setelah hasil pengiriman jawaban
 * berhasil dikonfirmasi oleh server dan sesuai
 * kebijakan retensi data sekolah.
 */
export async function clearExamSession(sessionId) {
    if (!sessionId) {
        throw new Error('ID sesi wajib diisi.');
    }

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            [
                STORES.SESSIONS,
                STORES.QUESTIONS,
                STORES.QUESTION_SNAPSHOTS,
                STORES.ANSWERS
            ],
            'readwrite'
        );

        transaction.objectStore(STORES.SESSIONS)
            .delete(sessionId);

        for (const storeName of [
            STORES.QUESTIONS,
            STORES.QUESTION_SNAPSHOTS,
            STORES.ANSWERS
        ]) {
            const store = transaction.objectStore(storeName);
            const index = store.index('sessionId');
            const request = index.openCursor(
                IDBKeyRange.only(sessionId)
            );

            request.onsuccess = () => {
                const cursor = request.result;

                if (cursor) {
                    cursor.delete();
                    cursor.continue();
                }
            };
        }

        transaction.oncomplete = () => resolve(true);

        transaction.onerror = () => {
            reject(
                transaction.error ||
                new Error('Gagal membersihkan data sesi.')
            );
        };
    });
}

/**
 * Memeriksa ketersediaan IndexedDB.
 */
export function isIndexedDBAvailable() {
    return typeof window !== 'undefined' &&
        Boolean(window.indexedDB);
}
