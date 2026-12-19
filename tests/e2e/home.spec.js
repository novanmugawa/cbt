import { test, expect } from '@playwright/test';

test('halaman utama CBT ASTS tampil dan menyediakan dua jalur login', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/CBT ASTS/i);
    await expect(page.getByRole('heading', { name: /Selamat Datang di CBT ASTS/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Login Peserta' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Login Petugas' })).toBeVisible();
    expect(pageErrors).toEqual([]);
});

test('navigasi login petugas dan kembali ke halaman utama berfungsi', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Login Petugas' }).click();

    await expect(page.getByRole('heading', { name: 'Login Petugas' })).toBeVisible();
    await expect(page.getByLabel('Email Petugas')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Password' })).toBeVisible();

    await page.getByRole('button', { name: /Kembali ke Halaman Utama/i }).click();
    await expect(page.getByRole('button', { name: 'Login Peserta' })).toBeVisible();
});

test('halaman utama tetap terlihat pada viewport mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Login Peserta' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Login Petugas' })).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
});
