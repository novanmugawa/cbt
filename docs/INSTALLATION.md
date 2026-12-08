
# PANDUAN INSTALASI CBT ASTS

## SMK Muhammadiyah 3 Wates

**Tahun Pelajaran:** 2026/2027  
**Semester:** Genap  
**Nama Sistem:** CBT ASTS  
**Frontend:** Vite + JavaScript  
**Hosting:** Cloudflare Pages  
**Backend:** Supabase  
**Database:** PostgreSQL  
**Repository:** GitHub  

---

# 1. Persiapan

Sebelum instalasi, siapkan akun berikut:

1. GitHub untuk menyimpan source code.
2. Supabase untuk database, autentikasi, dan Edge Functions.
3. Cloudflare untuk hosting aplikasi.

Siapkan juga:

- Repository GitHub proyek CBT ASTS.
- Supabase Project.
- Cloudflare Pages Project.
- URL Supabase.
- Supabase Anon/Publishable Key.
- Supabase Service Role Key untuk konfigurasi server saja.

**PENTING:** Jangan pernah memasukkan Service Role Key ke dalam source code frontend, file `.env` yang dipublikasikan, atau repository GitHub.

---

# 2. Struktur Proyek

Struktur utama proyek:

```text
cbt-asts/
├── public/
├── src/
├── scripts/
├── docs/
├── supabase/
│   ├── functions/
│   └── migrations/
├── index.html
├── package.json
├── vite.config.js
├── .env.example
└── README.md
```

Pastikan seluruh file yang diperlukan sudah tersedia di repository.

---

# 3. Instalasi Database Supabase

## 3.1 Membuat Supabase Project

1. Buka https://supabase.com
2. Login menggunakan akun Supabase.
3. Buat project baru.
4. Isi nama project: `cbt-asts-smk-muhammadiyah-3-wates`.
5. Pilih region yang sesuai.
6. Buat database password yang kuat.
7. Simpan password di tempat aman.
8. Tunggu sampai project selesai dibuat.

## 3.2 Mengambil Informasi API

Masuk ke:

**Project Settings → API**

Catat:

- Project URL
- Publishable Key atau Anon Key
- Secret Key atau Service Role Key

Gunakan Publishable/Anon Key di frontend.

Service Role Key hanya digunakan pada lingkungan server tepercaya.

## 3.3 Menjalankan Migration

Buka:

**Supabase → SQL Editor → New Query**

Jalankan migration secara berurutan:

1. `001_initial_schema.sql`
2. `002_auth_accounts.sql`
3. `003_security_policies.sql`

Jalankan satu per satu dan periksa hasilnya.

Jangan menjalankan migration yang sama berulang kali jika script tidak dirancang idempotent.

Setelah selesai, periksa tabel melalui:

**Database → Tables**

Pastikan tabel inti tersedia, termasuk:

- profiles
- academic_years
- classes
- students
- subjects
- exams
- questions
- question_options
- exam_assignments
- exam_sessions
- exam_answers
- exam_results
- exam_violations
- audit_logs

**Catatan:** Nama tabel dan kolom harus dicocokkan dengan seluruh Edge Function yang digunakan. Jangan lanjut ke pengujian produksi jika masih ada perbedaan struktur.

---

# 4. Konfigurasi Supabase Authentication

Masuk ke:

**Authentication → Settings**

Atur kebijakan autentikasi sesuai kebutuhan sekolah.

Rekomendasi:

- Gunakan akun peserta yang dibuat oleh administrator.
- Gunakan akun guru, admin, dan proktor yang terdaftar.
- Jangan mengizinkan pendaftaran akun petugas secara bebas.
- Gunakan password kuat.
- Atur masa berlaku sesi sesuai kebutuhan ujian.

Pastikan mekanisme login peserta menggunakan email internal yang valid menurut konfigurasi Supabase Auth.

Jika menggunakan domain email internal, sesuaikan dengan konfigurasi fungsi impor siswa.

---

# 5. Konfigurasi Supabase Edge Functions

Edge Functions menjalankan proses penting seperti:

- Login peserta dan petugas.
- Membuat akun.
- Memulai ujian.
- Sinkronisasi sesi.
- Mengumpulkan jawaban.
- Monitoring peserta.
- Koreksi esai.
- Impor data siswa.
- Impor soal.

## 5.1 Menyiapkan Supabase CLI

Untuk deployment, gunakan komputer yang memiliki Node.js dan Supabase CLI.

Dokumentasi:
https://supabase.com/docs/guides/cli

## 5.2 Login Supabase CLI

Jalankan:

```bash
supabase login
```

## 5.3 Menghubungkan Project

Jalankan:

```bash
supabase link --project-ref PROJECT_REF
```

Ganti `PROJECT_REF` dengan referensi project Supabase.

## 5.4 Mengatur Secret

Jalankan:

```bash
supabase secrets set STUDENT_AUTH_EMAIL_DOMAIN=domain-sekolah.example
```

Ganti domain contoh dengan domain yang benar-benar dimiliki atau dikonfigurasi untuk autentikasi.

Atur juga secret bawaan yang diperlukan oleh runtime Supabase sesuai dokumentasi platform.

Jangan menyimpan secret dalam repository.

## 5.5 Deployment Functions

Contoh:

```bash
supabase functions deploy auth-login
supabase functions deploy admin-create-account
supabase functions deploy exam-start
supabase functions deploy exam-sync
supabase functions deploy exam-submit
supabase functions deploy exam-monitor
supabase functions deploy exam-grade
supabase functions deploy import-students
supabase functions deploy import-questions
```

Deploy hanya setelah seluruh fungsi lolos pemeriksaan dan cocok dengan struktur database.

---

# 6. Konfigurasi Frontend

## 6.1 File Environment

Gunakan `.env.example` sebagai contoh konfigurasi.

Buat file `.env.local` pada lingkungan pengembangan:

```env
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
VITE_APP_NAME=CBT ASTS SMK Muhammadiyah 3 Wates
VITE_APP_VERSION=1.0.0
```

Ganti nilai contoh dengan konfigurasi project yang benar.

File `.env.local` tidak boleh dimasukkan ke repository.

## 6.2 Instalasi Dependency

Di komputer pengembangan, jalankan:

```bash
npm install
```

## 6.3 Menjalankan Aplikasi Lokal

Jalankan:

```bash
npm run dev
```

Buka alamat lokal yang ditampilkan Vite.

## 6.4 Build Produksi

Jalankan:

```bash
npm run build
```

Hasil build berada pada folder:

```text
dist/
```

Folder tersebut yang akan dipublikasikan ke Cloudflare Pages.

---

# 7. Deployment Cloudflare Pages

## 7.1 Menghubungkan GitHub

1. Login ke https://dash.cloudflare.com
2. Buka Workers & Pages.
3. Pilih Create Application.
4. Pilih Pages.
5. Pilih Connect to Git.
6. Hubungkan akun GitHub.
7. Pilih repository CBT ASTS.

## 7.2 Build Configuration

Gunakan konfigurasi berikut:

| Pengaturan | Nilai |
|---|---|
| Framework preset | Vite |
| Production branch | main |
| Build command | npm run build |
| Build output directory | dist |
| Root directory | / |

Pastikan nama branch sesuai dengan branch utama repository.

## 7.3 Environment Variables

Tambahkan:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_APP_NAME
VITE_APP_VERSION
```

Gunakan nilai sesuai project Supabase.

Jangan masukkan Service Role Key sebagai environment variable frontend.

## 7.4 Deploy

Klik Save and Deploy.

Setelah proses build berhasil, Cloudflare Pages akan memberikan alamat aplikasi.

Contoh format:

```text
https://nama-proyek.pages.dev
```

Alamat ini hanya contoh, bukan alamat aplikasi yang sudah dibuat.

---

# 8. Konfigurasi CORS

Pastikan Supabase Edge Functions mengizinkan domain aplikasi Cloudflare Pages.

Tambahkan domain produksi pada konfigurasi CORS.

Contoh:

```text
https://nama-proyek.pages.dev
```

Jika menggunakan domain sekolah sendiri, tambahkan domain tersebut juga.

Jangan menggunakan wildcard untuk akses produksi jika tidak diperlukan.

CORS bukan pengganti autentikasi dan pemeriksaan hak akses.

---

# 9. Pembuatan Akun Administrator

Akun administrator pertama harus dibuat melalui prosedur provisioning yang aman.

Jangan membuka registrasi administrator secara publik.

Pastikan:

- Profile memiliki role admin.
- Status akun aktif.
- Email dan password terdaftar.
- Administrator dapat login.
- Administrator dapat mengakses dashboard.

Setelah akun pertama berhasil dibuat, uji pembuatan akun petugas lainnya.

---

# 10. Pengisian Data Awal

Masukkan data secara berurutan:

1. Tahun pelajaran.
2. Semester.
3. Data kelas.
4. Data siswa.
5. Data guru.
6. Data mata pelajaran.
7. Penugasan guru.
8. Data ujian.
9. Bank soal.
10. Penugasan peserta.

Lakukan pemeriksaan data sebelum ujian dijadwalkan.

---

# 11. Pengujian Sebelum Ujian

Lakukan pengujian dengan akun uji, bukan langsung menggunakan seluruh peserta.

Checklist:

- [ ] Login siswa berhasil.
- [ ] Login petugas berhasil.
- [ ] Role admin, guru, dan proktor sesuai.
- [ ] Data peserta tampil benar.
- [ ] Ujian dapat dimulai sesuai jadwal.
- [ ] Token ujian berfungsi jika diaktifkan.
- [ ] Soal dan opsi teracak.
- [ ] Kunci jawaban tidak dikirim ke browser.
- [ ] Jawaban tersimpan di IndexedDB.
- [ ] Pemulihan jawaban setelah refresh berjalan.
- [ ] Sinkronisasi heartbeat berjalan.
- [ ] Batas waktu ujian berfungsi.
- [ ] Pengumpulan jawaban berhasil.
- [ ] Nilai pilihan ganda benar.
- [ ] Koreksi esai berjalan.
- [ ] Monitoring proktor berjalan.
- [ ] Ekspor Excel berjalan.
- [ ] Tampilan Android dan komputer baik.

---

# 12. Persiapan Kapasitas 300 Peserta

Target 300 peserta bersamaan memerlukan pengujian beban.

Perhatikan:

- Kapasitas koneksi database.
- Batas request Supabase.
- Kapasitas Edge Functions.
- Jumlah koneksi aktif.
- Ukuran payload soal.
- Frekuensi heartbeat.
- Kecepatan jaringan sekolah.
- Beban proses pengumpulan jawaban.

Heartbeat 20 detik untuk 300 peserta menghasilkan sekitar 15 request per detik secara rata-rata.

Lakukan load test bertahap sebelum ujian sebenarnya.

Jangan menganggap paket gratis otomatis mampu menampung 300 peserta secara stabil.

---

# 13. Keamanan Sistem

Ketentuan wajib:

1. Service Role Key hanya berada di server.
2. Aktifkan Row Level Security pada tabel yang sesuai.
3. Verifikasi role di setiap Edge Function.
4. Peserta hanya dapat mengakses sesi miliknya.
5. Kunci jawaban tidak dikirim ke frontend.
6. Validasi seluruh input dari browser.
7. Batasi ukuran dan frekuensi request.
8. Simpan audit log untuk aktivitas penting.
9. Lindungi file impor dan ekspor.
10. Lakukan backup database secara berkala.

IndexedDB pada browser bukan penyimpanan yang sepenuhnya aman. Jawaban tetap harus divalidasi server saat dikumpulkan.

---

# 14. Pemeliharaan

Lakukan pemeriksaan rutin:

- Status Supabase.
- Status Cloudflare Pages.
- Error Edge Functions.
- Penggunaan database.
- Backup database.
- Log aktivitas.
- Data peserta.
- Hasil ujian.
- Akun petugas.

Sebelum setiap periode asesmen, lakukan simulasi ujian dari awal sampai akhir.

---

# 15. Catatan Penting

Panduan ini merupakan prosedur instalasi proyek CBT ASTS.

Deployment belum dianggap selesai hanya karena file tersedia di GitHub.

Sistem baru dapat digunakan setelah:

1. Database berhasil dibuat.
2. Migration berhasil dijalankan.
3. Edge Functions berhasil di-deploy.
4. Environment Variables benar.
5. Frontend berhasil di-build.
6. Pengujian fungsional berhasil.
7. Pengujian keamanan dan kapasitas selesai.

**Status dokumen:** Panduan instalasi awal CBT ASTS.
