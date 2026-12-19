# CBT ASTS — Sistem Computer Based Test

**SMK Muhammadiyah 3 Wates**  
Tahun Pelajaran **2026/2027** · Semester **Genap**

![CBT ASTS](https://img.shields.io/badge/CBT-ASTS-blue)
![Status](https://img.shields.io/badge/Status-Development-orange)
![Frontend](https://img.shields.io/badge/Frontend-Vite-646CFF)
![Backend](https://img.shields.io/badge/Backend-Supabase-3ECF8E)
![Hosting](https://img.shields.io/badge/Hosting-Cloudflare%20Pages-F38020)

CBT ASTS adalah aplikasi **Computer Based Test (CBT)** untuk mendukung pelaksanaan Asesmen Sumatif Tengah Semester di SMK Muhammadiyah 3 Wates.

Aplikasi dirancang dengan antarmuka responsif untuk komputer, laptop, tablet, dan smartphone Android. Sistem menggunakan frontend berbasis Vite, backend Supabase, serta GitHub sebagai repositori kode sumber.

> **Status proyek:** Dalam tahap pengembangan dan integrasi. Fitur serta kapasitas sistem harus melalui pengujian sebelum digunakan untuk asesmen resmi.

---

## 📌 Daftar Isi

1. [Gambaran Umum](#-gambaran-umum)
2. [Tujuan Sistem](#-tujuan-sistem)
3. [Fitur Utama](#-fitur-utama)
4. [Hak Akses Pengguna](#-hak-akses-pengguna)
5. [Teknologi](#-teknologi)
6. [Arsitektur Sistem](#-arsitektur-sistem)
7. [Struktur Proyek](#-struktur-proyek)
8. [Persyaratan Sistem](#-persyaratan-sistem)
9. [Instalasi Lokal](#-instalasi-lokal)
10. [Konfigurasi Supabase](#-konfigurasi-supabase)
11. [Menjalankan Aplikasi](#-menjalankan-aplikasi)
12. [Deployment](#-deployment)
13. [Keamanan](#-keamanan)
14. [Pengujian](#-pengujian)
15. [Dokumentasi](#-dokumentasi)
16. [Pengembangan Selanjutnya](#-pengembangan-selanjutnya)

---

## 🎯 Gambaran Umum

CBT ASTS dikembangkan untuk membantu sekolah melaksanakan asesmen secara digital melalui sistem terpusat.

Sistem mengintegrasikan:

- Pengelolaan data peserta dan petugas.
- Pengelolaan kelas dan mata pelajaran.
- Bank soal.
- Pengaturan jadwal asesmen.
- Pelaksanaan ujian secara online.
- Penyimpanan jawaban sementara di perangkat peserta.
- Pemantauan peserta oleh proktor.
- Penilaian otomatis pilihan ganda.
- Koreksi manual soal esai.
- Rekapitulasi dan analisis hasil asesmen.

## 🎓 Tujuan Sistem

1. Mempermudah pengelolaan asesmen sekolah.
2. Mengurangi penggunaan kertas.
3. Mempercepat proses penilaian pilihan ganda.
4. Memudahkan guru mengoreksi soal esai.
5. Menyediakan pemantauan pelaksanaan ujian.
6. Menyediakan rekap nilai yang terorganisasi.
7. Mendukung pelaksanaan asesmen melalui berbagai perangkat.

## 🚀 Fitur Utama

### 1. Manajemen peserta

- Login peserta menggunakan identitas dan password.
- Data peserta terhubung dengan database Supabase.
- Pengelompokan peserta berdasarkan kelas.
- Validasi hak peserta untuk mengikuti asesmen.

### 2. Manajemen petugas

- Login petugas.
- Hak akses berdasarkan peran.
- Pengelolaan akun administrator, guru, dan proktor.

### 3. Bank soal

- Soal pilihan ganda.
- Soal esai.
- Dukungan media soal sesuai implementasi.
- Pengelompokan soal berdasarkan mata pelajaran.
- Pengaturan bobot nilai.
- Import soal melalui spreadsheet.

### 4. Pelaksanaan asesmen

- Halaman ujian responsif.
- Pengaturan waktu pengerjaan.
- Pengacakan soal.
- Pengacakan pilihan jawaban.
- Navigasi nomor soal.
- Penanda soal ragu-ragu.
- Penyimpanan jawaban sementara di IndexedDB.
- Sinkronisasi status sesi secara berkala.
- Pengumpulan jawaban akhir.

### 5. Monitoring proktor

- Pemantauan status peserta.
- Pemantauan aktivitas sesi.
- Pencatatan kejadian pelanggaran.
- Informasi koneksi dan heartbeat.
- Informasi status pengumpulan ujian.

### 6. Penilaian dan hasil

- Penilaian otomatis pilihan ganda.
- Penyimpanan jawaban esai untuk koreksi guru.
- Rekap nilai peserta.
- Analisis hasil asesmen.
- Ekspor hasil ke Excel.

**Catatan:** Ketersediaan dan kestabilan setiap fitur harus diverifikasi melalui pengujian integrasi.

---

## 👥 Hak Akses Pengguna

| Peran | Hak akses utama |
|---|---|
| Peserta | Login, mengikuti ujian, menyimpan dan mengumpulkan jawaban |
| Admin | Mengelola data, akun, kelas, mapel, soal, dan asesmen |
| Guru | Mengelola soal sesuai kewenangan, mengoreksi esai, melihat hasil |
| Proktor | Memantau peserta dan aktivitas ujian |

Hak akses harus diterapkan dan divalidasi di sisi server, bukan hanya dengan menyembunyikan menu di frontend.

---

## 🛠️ Teknologi

| Teknologi | Kegunaan |
|---|---|
| HTML, CSS, JavaScript | Antarmuka aplikasi |
| Vite | Development server dan build frontend |
| Supabase | Database PostgreSQL, autentikasi, dan Edge Functions |
| GitHub | Repositori dan pengelolaan kode |
| Cloudflare Pages | Hosting frontend |
| IndexedDB | Penyimpanan jawaban sementara di browser |
| XLSX | Pengolahan spreadsheet dan ekspor Excel |
| Mammoth | Pemrosesan dokumen DOCX sesuai implementasi |

Versi dependensi mengikuti konfigurasi pada `package.json`.

---

## 🏗️ Arsitektur Sistem

```text
                 PESERTA / PETUGAS
                         |
                         v
                 CLOUDFLARE PAGES
                  FRONTEND CBT ASTS
                         |
             +-----------+-----------+
             |                       |
             v                       v
        SUPABASE AUTH           EDGE FUNCTIONS
             |                       |
             |             +---------+---------+
             |             |                   |
             v             v                   v
        USER SESSION    POSTGRESQL         PROSES UJIAN
                            |
                 +----------+----------+
                 |          |          |
                 v          v          v
              PESERTA    BANK SOAL    HASIL UJIAN

       BROWSER PESERTA
              |
              v
          INDEXEDDB
     JAWABAN SEMENTARA
```

Alur penyimpanan jawaban:

1. Peserta membuka sesi ujian.
2. Browser memuat soal yang menjadi hak peserta.
3. Jawaban sementara disimpan di IndexedDB.
4. Frontend melakukan sinkronisasi status sesi secara berkala.
5. Saat peserta mengumpulkan ujian, jawaban dikirim ke backend.
6. Backend memvalidasi jawaban dan melakukan penilaian pilihan ganda.
7. Hasil disimpan ke database.

IndexedDB bukan pengganti pengumpulan akhir. Jawaban yang belum berhasil dikirim tetap berisiko hilang jika perangkat rusak atau data browser terhapus.

---

## 📁 Struktur Proyek

```text
cbt/
│
├── public/
│   ├── favicon.svg
│   ├── logo.svg
│   ├── logo-sekolah.png
│   └── manifest.json
│
├── src/
│   ├── assets/
│   ├── components/
│   ├── pages/
│   ├── services/
│   ├── database/
│   ├── styles/
│   ├── utils/
│   ├── router/
│   └── config/
│
├── scripts/
│   ├── import-students.js
│   ├── import-questions.js
│   └── export-results.js
│
├── supabase/
│   ├── functions/
│   │   ├── _shared/
│   │   ├── auth-login/
│   │   ├── admin-create-account/
│   │   ├── exam-start/
│   │   ├── exam-sync/
│   │   ├── exam-submit/
│   │   ├── exam-monitor/
│   │   ├── exam-grade/
│   │   ├── import-students/
│   │   └── import-questions/
│   │
│   └── migrations/
│
├── docs/
├── index.html
├── package.json
├── vite.config.js
├── .env.example
├── .gitignore
└── README.md
```

Struktur di atas merupakan gambaran susunan modul proyek. Isi dan kelengkapan setiap direktori mengikuti file yang tersedia di repository.

---

## 💻 Persyaratan Sistem

Untuk menjalankan aplikasi di komputer pengembang:

- Node.js versi yang kompatibel dengan Vite 7.
- npm.
- Browser modern seperti Google Chrome atau Microsoft Edge.
- Akun GitHub.
- Proyek Supabase.
- Akun Cloudflare untuk deployment.

---

## ⚙️ Instalasi Lokal

### 1. Clone repository

```bash
git clone https://github.com/novanmugawa/cbt.git
```

### 2. Masuk ke direktori proyek

```bash
cd cbt
```

### 3. Instal dependensi

```bash
npm install
```

### 4. Buat file konfigurasi environment

Salin `.env.example` menjadi `.env`.

Isi nilai konfigurasi berdasarkan proyek Supabase yang digunakan.

```env
VITE_SUPABASE_URL=https://PROJECT-REF-ANDA.supabase.co
VITE_SUPABASE_ANON_KEY=MASUKKAN_PUBLISHABLE_KEY_ANDA

VITE_APP_NAME=CBT ASTS
VITE_APP_VERSION=1.0.0
VITE_APP_SCHOOL=SMK Muhammadiyah 3 Wates
VITE_ACADEMIC_YEAR=2026/2027
VITE_SEMESTER=Genap
VITE_APP_ENV=development
```

Jangan memasukkan service role key atau password database ke variabel frontend yang diawali `VITE_`.

---

## 🗄️ Konfigurasi Supabase

### 1. Buat proyek Supabase

Buat proyek baru melalui:

https://supabase.com/

Simpan informasi berikut secara aman:

- Project URL.
- Publishable key atau anon key.
- Service role key untuk server.
- Password database.

### 2. Siapkan database — WAJIB audit sebelum migrasi

**Jangan menjalankan seluruh migration 001–086 secara massal pada database Supabase CBT ASTS yang sudah ada.** Database proyek ini sebelumnya telah memiliki tabel, enum, fungsi, trigger, dan kebijakan yang dibuat sebagian secara manual. Struktur aktualnya berbeda dari asumsi beberapa migration awal.

Status audit saat ini:
- Migration 001–080 belum diterapkan ke database proyek yang sudah ada.
- Migration 081–086 juga masih berupa file repository dan belum diterapkan.
- Database yang sudah ada harus direkonsiliasi berdasarkan struktur aktual; jangan menghapus tabel, membuat ulang database, atau menjalankan `supabase db push` tanpa rencana migrasi yang telah diverifikasi.
- File `supabase/diagnostics/verify_reconciliation_081_086.sql` merupakan pemeriksaan baca-saja untuk memeriksa objek yang diperlukan setelah proses rekonsiliasi. File ini bukan migration.

Sebelum mengubah database:
1. Buat backup database dan pastikan backup dapat dipulihkan.
2. Bandingkan tabel, kolom, tipe enum, constraint, indeks, trigger, fungsi, RLS, dan grants aktual dengan kebutuhan aplikasi.
3. Uji SQL pada database staging yang terpisah.
4. Jalankan hanya perubahan yang telah ditinjau dan terbukti kompatibel.
5. Verifikasi hasilnya sebelum deployment Edge Functions.

Untuk database Supabase baru yang benar-benar kosong, tetap validasi seluruh rangkaian migration pada PostgreSQL/Supabase staging terlebih dahulu. Jangan menganggap keberhasilan build frontend sebagai bukti migration database valid.

### 3. Konfigurasi Edge Functions

Edge Functions menggunakan environment secrets di Supabase.

Contoh konfigurasi secret server:

```bash
supabase secrets set SUPABASE_URL=https://PROJECT-REF-ANDA.supabase.co

supabase secrets set SUPABASE_ANON_KEY=ANON_KEY_ANDA

supabase secrets set SUPABASE_SERVICE_ROLE_KEY=SERVICE_ROLE_KEY_ANDA
```

Jangan menyimpan service role key di repository publik.

### 4. Deploy Edge Functions

Setiap fungsi harus dideploy sesuai nama direktori dan konfigurasi Supabase.

Contoh:

```bash
supabase functions deploy auth-login

supabase functions deploy exam-start

supabase functions deploy exam-sync

supabase functions deploy exam-submit
```

Deploy fungsi lainnya setelah seluruh dependensi dan konfigurasi diperiksa.

---

## ▶️ Menjalankan Aplikasi

Jalankan development server:

```bash
npm run dev
```

Buka alamat lokal yang ditampilkan Vite di terminal, biasanya:

```text
http://localhost:5173
```

### Build produksi

```bash
npm run build
```

### Preview hasil build

```bash
npm run preview
```

Jika proses build gagal, periksa pesan error sebelum melakukan deployment.

---

## ☁️ Deployment

### Frontend — Cloudflare Pages

1. Login ke Cloudflare.
2. Buka Workers & Pages.
3. Pilih Create Application.
4. Hubungkan repository GitHub `novanmugawa/cbt`.
5. Pilih branch `main`.
6. Gunakan konfigurasi build berikut:

| Pengaturan | Nilai |
|---|---|
| Framework preset | Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | `/` |

Tambahkan environment variables yang diperlukan:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_APP_NAME
VITE_APP_VERSION
VITE_APP_SCHOOL
VITE_ACADEMIC_YEAR
VITE_SEMESTER
VITE_APP_ENV
```

Sesuaikan konfigurasi dengan file `.env.example` dan kebutuhan aplikasi.

### Backend — Supabase

Backend tetap berada di Supabase:

- Database PostgreSQL.
- Authentication.
- Edge Functions.
- Row Level Security.
- Storage jika digunakan untuk media soal.

Pastikan URL frontend produksi telah diizinkan dalam konfigurasi CORS dan redirect autentikasi.

---

## 🔐 Keamanan

Keamanan merupakan bagian penting karena aplikasi digunakan untuk asesmen sekolah.

Prinsip keamanan yang harus diterapkan:

1. Service role key hanya digunakan pada server.
2. Kunci jawaban tidak boleh dikirim ke frontend peserta.
3. Validasi identitas dilakukan di backend.
4. Hak akses berdasarkan role.
5. Row Level Security diterapkan pada tabel yang relevan.
6. Pengumpulan jawaban harus divalidasi server.
7. Aktivitas pelanggaran dicatat untuk kebutuhan monitoring.
8. Gunakan HTTPS.
9. Hindari menyimpan password dalam bentuk teks biasa.
10. Lakukan backup database secara berkala.

### Perlindungan repository

Pastikan file berikut tidak masuk ke GitHub:

```text
.env
.env.local
.env.production
node_modules/
dist/
```

Jika secret pernah terlanjur dipublikasikan, segera rotasi atau ganti secret tersebut.

---

## 🧪 Pengujian

Sebelum digunakan untuk ujian resmi, lakukan pengujian berikut:

- [ ] Login peserta.
- [ ] Login administrator.
- [ ] Login guru.
- [ ] Login proktor.
- [ ] Validasi kelas dan mata pelajaran.
- [ ] Pembuatan dan pengaturan asesmen.
- [ ] Import bank soal.
- [ ] Pengacakan soal.
- [ ] Pengacakan pilihan jawaban.
- [ ] Penyimpanan jawaban IndexedDB.
- [ ] Pemulihan jawaban setelah refresh.
- [ ] Sinkronisasi heartbeat.
- [ ] Pencatatan pelanggaran.
- [ ] Pengumpulan jawaban akhir.
- [ ] Penilaian pilihan ganda.
- [ ] Koreksi esai.
- [ ] Rekap nilai.
- [ ] Ekspor Excel.
- [ ] Pengujian perangkat Android.
- [ ] Pengujian beban 300 peserta bersamaan.

**Target kapasitas 300 peserta bersamaan merupakan sasaran pengembangan, bukan jaminan kapasitas yang sudah teruji.** Lakukan load testing pada infrastruktur yang akan digunakan.

---

## 📚 Dokumentasi

Dokumentasi teknis disimpan dalam folder `docs/`.

Dokumen yang direncanakan:

| Dokumen | Keterangan |
|---|---|
| `INSTALLATION.md` | Panduan instalasi |
| `DATABASE.md` | Struktur database |
| `API.md` | Dokumentasi API |
| `USER_GUIDE.md` | Panduan pengguna |
| `SECURITY.md` | Panduan keamanan |

---

## 🛣️ Pengembangan Selanjutnya

Rencana pengembangan CBT ASTS:

- [ ] Audit struktur database.
- [ ] Audit seluruh Edge Functions.
- [ ] Integrasi seluruh frontend dan backend.
- [ ] Penyelesaian dashboard admin.
- [ ] Penyelesaian dashboard guru.
- [ ] Penyelesaian dashboard proktor.
- [ ] Penyempurnaan autosave dan sinkronisasi.
- [ ] Penyempurnaan monitoring pelanggaran.
- [ ] Pengujian keamanan.
- [ ] Pengujian beban.
- [ ] Deployment produksi.
- [ ] Uji coba asesmen terbatas.
- [ ] Persiapan penggunaan resmi.

---

## 🤝 Kontribusi

Pengembangan dilakukan secara bertahap melalui repository GitHub.

Repository:

https://github.com/novanmugawa/cbt

Setiap perubahan sebaiknya:

1. Memiliki tujuan yang jelas.
2. Tidak mengandung secret atau kredensial.
3. Tidak merusak fitur yang sudah berjalan.
4. Melalui pemeriksaan dan pengujian sebelum digunakan.

---

## 🏫 Informasi Proyek

| Informasi | Keterangan |
|---|---|
| Nama aplikasi | CBT ASTS |
| Sekolah | SMK Muhammadiyah 3 Wates |
| Tahun pelajaran | 2026/2027 |
| Semester | Genap |
| Jenis aplikasi | Computer Based Test |
| Frontend | Vite |
| Backend | Supabase |
| Hosting frontend | Cloudflare Pages |
| Repository | GitHub |

---

**CBT ASTS — SMK Muhammadiyah 3 Wates**

*Mendukung asesmen digital yang terstruktur, efisien, dan bertanggung jawab.*
