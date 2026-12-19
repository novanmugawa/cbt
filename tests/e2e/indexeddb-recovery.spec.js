import { test, expect } from '@playwright/test';

test('IndexedDB menyimpan snapshot soal terpisah untuk setiap sesi', async ({ page }) => {
    await page.goto('/');

    const result = await page.evaluate(async () => {
        const db = await import('/src/database/indexedDB.js');

        await db.saveExamQuestions('session-a', [
            { id: 'shared-question-id', text: 'Soal sesi A' }
        ]);
        await db.saveExamQuestions('session-b', [
            { id: 'shared-question-id', text: 'Soal sesi B' }
        ]);

        const [a, b] = await Promise.all([
            db.getExamQuestions('session-a'),
            db.getExamQuestions('session-b')
        ]);

        return {
            a: a.map((item) => item.text),
            b: b.map((item) => item.text)
        };
    });

    expect(result.a).toEqual(['Soal sesi A']);
    expect(result.b).toEqual(['Soal sesi B']);
});

test('upgrade database versi 3 mempertahankan jawaban lokal dan mendukung snapshot versi 4', async ({ page }) => {
    await page.goto('/');

    const result = await page.evaluate(async () => {
        const name = 'CBT_ASTS_DATABASE';

        // Simulasikan database versi 3 yang telah memiliki jawaban peserta.
        await new Promise((resolve, reject) => {
            const request = indexedDB.open(name, 3);

            request.onupgradeneeded = () => {
                const database = request.result;

                if (!database.objectStoreNames.contains('exam_sessions')) {
                    database.createObjectStore('exam_sessions', { keyPath: 'sessionId' });
                }

                if (!database.objectStoreNames.contains('exam_questions')) {
                    const store = database.createObjectStore('exam_questions', { keyPath: 'id' });
                    store.createIndex('sessionId', 'sessionId', { unique: false });
                }

                if (!database.objectStoreNames.contains('exam_answers')) {
                    const store = database.createObjectStore('exam_answers', { keyPath: 'id' });
                    store.createIndex('sessionId', 'sessionId', { unique: false });
                    store.createIndex('questionId', 'questionId', { unique: false });
                }

                if (!database.objectStoreNames.contains('exam_settings')) {
                    database.createObjectStore('exam_settings', { keyPath: 'key' });
                }
            };

            request.onsuccess = () => {
                const database = request.result;
                const transaction = database.transaction('exam_answers', 'readwrite');
                transaction.objectStore('exam_answers').put({
                    id: 'session-old_question-old',
                    sessionId: 'session-old',
                    questionId: 'question-old',
                    answerData: 'Jawaban yang sudah tersimpan',
                    syncStatus: 'pending'
                });
                transaction.oncomplete = () => {
                    database.close();
                    resolve(true);
                };
                transaction.onerror = () => reject(transaction.error);
            };

            request.onerror = () => reject(request.error);
        });

        const db = await import('/src/database/indexedDB.js');
        const preserved = await db.getAllAnswers('session-old');

        await db.saveExamQuestions('session-new', [
            { id: 'question-new', text: 'Snapshot baru' }
        ]);
        const questions = await db.getExamQuestions('session-new');

        return {
            preserved: preserved.map((item) => item.answerData),
            questions: questions.map((item) => item.text)
        };
    });

    expect(result.preserved).toEqual(['Jawaban yang sudah tersimpan']);
    expect(result.questions).toEqual(['Snapshot baru']);
});


test('pemulihan offline hanya menemukan sesi milik akun yang sama', async ({ page }) => {
    await page.goto('/');

    const result = await page.evaluate(async () => {
        const db = await import('/src/database/indexedDB.js');

        await db.saveExamSession({
            sessionId: 'offline-session',
            profileId: 'profile-owner',
            status: 'started',
            deadline_at: '2099-12-31T23:59:59.000Z',
            examSnapshot: { id: 'exam-1', title: 'Ujian Offline' },
            studentSnapshot: { profile_id: 'profile-owner', full_name: 'Peserta Uji' }
        });
        await db.saveExamQuestions('offline-session', [
            { id: 'offline-question', text: 'Soal yang dicache' }
        ]);
        await db.saveAnswer({
            sessionId: 'offline-session',
            questionId: 'offline-question',
            answerData: 'Jawaban lokal'
        });

        const ownerSession = await db.getRecoverableExamSession('profile-owner');
        const otherSession = await db.getRecoverableExamSession('another-profile');
        const answers = await db.getAllAnswers('offline-session');

        return {
            owner: ownerSession?.sessionId || null,
            other: otherSession?.sessionId || null,
            answer: answers[0]?.answerData || null
        };
    });

    expect(result.owner).toBe('offline-session');
    expect(result.other).toBeNull();
    expect(result.answer).toBe('Jawaban lokal');
});
