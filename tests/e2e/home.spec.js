import { test, expect } from '@playwright/test';

test('halaman login peserta tampil dengan pilihan login petugas', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/CBT ASTS/i);
    await expect(page.getByRole('heading', { name: 'Login Peserta' })).toBeVisible();
    await expect(page.getByLabel('NIS / Nomor Induk Siswa')).toBeVisible();
    await expect(page.locator('#student-password')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Masuk ke Sistem' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Petugas', exact: true })).toBeVisible();
    expect(pageErrors).toEqual([]);
});

test('navigasi login petugas dan kembali ke login peserta berfungsi', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Petugas', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Login Petugas' })).toBeVisible();
    await expect(page.getByLabel('Email Petugas')).toBeVisible();
    await expect(page.locator('#staff-password')).toBeVisible();

    await page.getByRole('button', { name: /Kembali ke Halaman Utama/i }).click();
    await expect(page.getByRole('heading', { name: /Selamat Datang di CBT ASTS/i })).toBeVisible();
    await page.getByRole('button', { name: 'Login Peserta' }).click();
    await expect(page.getByRole('heading', { name: 'Login Peserta' })).toBeVisible();
});

test('halaman login tetap terlihat pada viewport mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Login Peserta' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Masuk ke Sistem' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Petugas', exact: true })).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
});
