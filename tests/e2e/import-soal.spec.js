import { test, expect } from '@playwright/test';

const subject = {
    id: '11111111-1111-4111-8111-111111111111',
    subject_code: 'DDTJKT',
    name: 'Dasar-Dasar TJKT'
};

async function openImportPage(page) {
    await page.goto('/');
    await page.evaluate(async (subjectData) => {
        const { renderImportSoal } = await import('/src/pages/admin/ImportSoal.js');
        const mount = document.createElement('div');
        mount.id = 'import-soal-test-root';
        document.body.append(mount);
        window.__importCalls = [];
        renderImportSoal(mount, {
            subjects: [subjectData],
            onImport: async (questions) => {
                window.__importCalls = questions;
                return {
                    success: true,
                    data: {
                        report: questions.map((_, index) => ({
                            row: index + 1,
                            success: true,
                            message: 'Berhasil diimpor.'
                        }))
                    }
                };
            }
        });
    }, subject);
}

test('impor CSV valid dapat dipratinjau, divalidasi, dan dikirim ke callback', async ({ page }) => {
    await openImportPage(page);

    const csv = [
        'subject_code,question_type,question_text,option_A,option_B,option_C,option_D,option_E,correct_option,points',
        'DDTJKT,mcq,"Apa fungsi router?","Menghubungkan jaringan","Mencetak","Menyimpan","Memindai","Memutar audio",A,2'
    ].join('\n');

    await page.locator('.cbt-import-file').setInputFiles({
        name: 'soal.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv)
    });

    await expect(page.locator('.cbt-import-count')).toContainText('1 soal berhasil dibaca');
    await expect(page.locator('.cbt-import-validate')).toBeEnabled();
    await expect(page.locator('.cbt-import-save')).toBeDisabled();

    await page.locator('.cbt-import-validate').click();
    await expect(page.getByText('Semua soal lolos validasi')).toBeVisible();
    await expect(page.locator('.cbt-import-save')).toBeEnabled();

    await page.locator('.cbt-import-save').click();
    await expect(page.getByText('Hasil impor: 1 berhasil, 0 gagal.')).toBeVisible();
    const imported = await page.evaluate(() => window.__importCalls);
    expect(imported).toHaveLength(1);
    expect(imported[0].question_type).toBe('mcq');
    expect(imported[0].points).toBe(2);
});

test('nilai poin nol tidak diam-diam diubah menjadi satu', async ({ page }) => {
    await openImportPage(page);

    const csv = [
        'subject_code,question_type,question_text,option_A,option_B,option_C,option_D,option_E,correct_option,points',
        'DDTJKT,mcq,"Apa fungsi switch?","A","B","C","D","E",A,0'
    ].join('\n');

    await page.locator('.cbt-import-file').setInputFiles({
        name: 'soal-nol.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv)
    });

    await page.locator('.cbt-import-validate').click();
    await expect(page.getByText(/poin harus berupa angka lebih dari 0/i)).toBeVisible();
    await expect(page.locator('.cbt-import-save')).toBeDisabled();
});
