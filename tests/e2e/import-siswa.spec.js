import { test, expect } from '@playwright/test';

const klass = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'X TKJ 1'
};

async function openImportPage(page) {
    await page.goto('/');
    await page.evaluate(async ({ classData }) => {
        const { renderImportSiswa } = await import('/src/pages/admin/ImportSiswa.js');
        const mount = document.createElement('div');
        mount.id = 'import-siswa-test-root';
        document.body.append(mount);
        window.__studentImportCalls = [];
        window.__studentImportHandler = async () => ({
            success: true,
            data: { total: 1, succeeded: 1, failed: 0, results: [{ row_number: 2, nis: '20260001', success: true }] }
        });
        renderImportSiswa(mount, {
            classes: [classData],
            onImport: async (rows) => {
                window.__studentImportCalls.push(rows);
                return window.__studentImportHandler(rows);
            }
        });
    }, { classData: klass });
}
async function uploadCsv(page, lines) {
    const csv = ['NIS,Nama Lengkap,Kelas,Password', ...lines].join(String.fromCharCode(10));
    await page.locator('#student-import-file').setInputFiles({
        name: 'siswa.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv)
    });
}

test('impor CSV valid menyiapkan data tanpa menampilkan password', async ({ page }) => {
    await openImportPage(page);
    await uploadCsv(page, ['20260001,"Siswa Contoh",X TKJ 1,PasswordAman123']);

    await expect(page.locator('#student-import-preview')).toContainText('1 valid');
    await expect(page.locator('[data-action="import"]')).toBeEnabled();
    await expect(page.locator('#student-import-preview')).not.toContainText('PasswordAman123');

    await page.locator('[data-action="import"]').click();
    await expect(page.locator('#student-import-feedback')).toContainText('Berhasil: 1; gagal: 0');
    const sentRows = await page.evaluate(() => window.__studentImportCalls);
    expect(sentRows).toHaveLength(1);
    expect(sentRows[0][0]).toMatchObject({
        nis: '20260001',
        full_name: 'Siswa Contoh',
        class_id: klass.id
    });
    expect(sentRows[0][0].password).toBe('PasswordAman123');
});

test('NIS duplikat dan kelas yang tidak cocok ditandai tidak valid', async ({ page }) => {
    await openImportPage(page);
    await uploadCsv(page, [
        '20260001,"Siswa Satu",X TKJ 1,PasswordAman123',
        '20260001,"Siswa Duplikat",X TKJ 1,PasswordAman123',
        '20260002,"Siswa Kelas Salah",XI TKJ 9,PasswordAman123'
    ]);

    await expect(page.locator('#student-import-preview')).toContainText('1 valid');
    await expect(page.locator('#student-import-preview')).toContainText('NIS duplikat di dalam file');
    await expect(page.locator('#student-import-preview')).toContainText('Nama kelas tidak cocok');
    await expect(page.locator('[data-action="import"]')).toBeEnabled();
});

test('baris gagal dari server tetap dapat dicoba ulang tanpa mengirim ulang baris sukses', async ({ page }) => {
    await openImportPage(page);
    await page.evaluate(() => {
        window.__retryCount = 0;
        window.__studentImportHandler = async (rows) => {
            window.__retryCount += 1;
            if (window.__retryCount === 1) {
                return {
                    success: true,
                    data: {
                        total: 2, succeeded: 1, failed: 1,
                        results: [
                            { row_number: 2, nis: '20260001', success: true, message: 'Berhasil' },
                            { row_number: 3, nis: '20260002', success: false, message: 'Koneksi database terputus' }
                        ]
                    }
                };
            }
            return {
                success: true,
                data: {
                    total: 1, succeeded: 1, failed: 0,
                    results: [{ row_number: 3, nis: '20260002', success: true, message: 'Berhasil' }]
                }
            };
        };
    });
    await uploadCsv(page, [
        '20260001,"Siswa Satu",X TKJ 1,PasswordAman123',
        '20260002,"Siswa Dua",X TKJ 1,PasswordAman456'
    ]);

    await page.locator('[data-action="import"]').click();
    await expect(page.locator('#student-import-preview')).toContainText('Perlu dicoba lagi');
    await expect(page.locator('[data-action="import"]')).toBeEnabled();
    await expect(page.locator('[data-action="import"]')).toContainText('Impor 1 Siswa Valid');

    await page.locator('[data-action="import"]').click();
    await expect(page.locator('#student-import-feedback')).toContainText('Berhasil: 1; gagal: 0');
    const calls = await page.evaluate(() => window.__studentImportCalls);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toHaveLength(2);
    expect(calls[1]).toHaveLength(1);
    expect(calls[1][0].nis).toBe('20260002');
});


test('baris dengan rollback tidak tuntas diblokir dari impor ulang', async ({ page }) => {
    await openImportPage(page);
    await page.evaluate(() => {
        window.__studentImportHandler = async () => ({
            success: true,
            data: {
                total: 2, succeeded: 1, failed: 1,
                results: [
                    { row_number: 2, nis: '20260001', success: true, message: 'Berhasil' },
                    {
                        row_number: 3, nis: '20260002', success: false,
                        manual_intervention: true,
                        message: 'Pembersihan akun belum tuntas; perlu pemeriksaan administrator.'
                    }
                ]
            }
        });
    });
    await uploadCsv(page, [
        '20260001,"Siswa Satu",X TKJ 1,PasswordAman123',
        '20260002,"Siswa Dua",X TKJ 1,PasswordAman456'
    ]);

    await page.locator('[data-action="import"]').click();
    await expect(page.locator('#student-import-preview')).toContainText('Perlu pemeriksaan admin');
    await expect(page.locator('#student-import-preview')).toContainText('Jangan impor ulang');
    await expect(page.locator('[data-action="import"]')).toBeDisabled();
    await expect(page.locator('[data-action="import"]')).toContainText('Impor 0 Siswa Valid');
});
