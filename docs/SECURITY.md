
# SECURITY POLICY
# CBT ASTS SMK Muhammadiyah 3 Wates

**Tahun Pelajaran:** 2026/2027  
**Semester:** Genap  
**Versi Dokumen:** 1.0

---

# 1. TUJUAN KEAMANAN

Dokumen ini menjelaskan standar keamanan sistem CBT ASTS untuk melindungi:

- Identitas peserta didik.
- Akun guru, admin, dan proktor.
- Bank soal.
- Kunci jawaban.
- Jawaban peserta.
- Hasil asesmen.
- Aktivitas dan riwayat ujian.

Keamanan diterapkan pada frontend, backend, database, autentikasi, serta komunikasi antar layanan.

# 2. ARSITEKTUR KEAMANAN

Sistem menggunakan arsitektur:

- Frontend: Cloudflare Pages.
- Source code: GitHub.
- Backend: Supabase Edge Functions.
- Database: Supabase PostgreSQL.
- Authentication: Supabase Auth.
- Penyimpanan jawaban sementara: IndexedDB browser.

Prinsip utama:

1. Frontend tidak dipercaya sebagai sumber kebenaran.
2. Semua hak akses diperiksa di backend.
3. Kunci jawaban tidak dikirim ke browser peserta.
4. Service role key tidak boleh berada di frontend.
5. Data sensitif hanya dapat diakses oleh pengguna berwenang.
6. Setiap operasi penting harus dapat diaudit.

# 3. KEAMANAN KONFIGURASI

## 3.1 Environment Variables

Konfigurasi sensitif harus disimpan sebagai environment variables.

Contoh:

```env
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY

SUPABASE_URL=https://PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
STUDENT_AUTH_EMAIL_DOMAIN=school-owned-domain.example
```

Ketentuan:

- `VITE_SUPABASE_URL` boleh digunakan frontend.
- `VITE_SUPABASE_ANON_KEY` merupakan kunci publik, bukan pengganti keamanan RLS.
- `SUPABASE_SERVICE_ROLE_KEY` hanya boleh digunakan backend terpercaya.
- Jangan menggunakan awalan `VITE_` untuk service role key.
- Jangan memasukkan password atau secret ke repository GitHub.
- Jangan menampilkan secret di log atau pesan error.

## 3.2 File .env

File `.env` tidak boleh diunggah ke repository publik.

Gunakan `.env.example` hanya untuk contoh nama variabel tanpa nilai rahasia.

Jika secret terlanjur terunggah:
1. Hapus secret dari repository.
2. Segera rotasi atau ganti secret yang bocor.
3. Periksa riwayat commit.
4. Periksa kemungkinan penggunaan tidak sah.

Menghapus file pada commit terbaru tidak otomatis menghapus secret dari riwayat Git.

# 4. AUTENTIKASI PENGGUNA

Sistem menggunakan Supabase Auth.

Jenis peran:

| Role | Hak Akses |
|---|---|
| admin | Pengelolaan sistem |
| teacher | Penilaian dan analisis |
| proctor | Monitoring ujian |
| student | Mengikuti ujian |

Ketentuan:

1. Setiap pengguna wajib memiliki akun sendiri.
2. Password tidak boleh disimpan dalam bentuk teks biasa.
3. Password harus diproses oleh Supabase Auth.
4. Akun yang dinonaktifkan tidak boleh mengakses layanan.
5. Backend wajib memeriksa token autentikasi.
6. Backend wajib memeriksa peran pengguna.
7. Hak akses tidak boleh hanya ditentukan dari tampilan frontend.

# 5. ROLE BASED ACCESS CONTROL

## 5.1 Admin

Admin dapat:
- Mengelola data peserta.
- Mengelola kelas.
- Mengelola guru.
- Mengelola mata pelajaran.
- Mengelola bank soal.
- Mengatur asesmen.
- Melihat hasil asesmen.
- Mengelola akun.

## 5.2 Guru

Guru dapat:
- Melihat asesmen yang ditugaskan.
- Melihat jawaban peserta sesuai penugasan.
- Mengoreksi esai.
- Melihat analisis nilai sesuai hak akses.

Guru tidak boleh mengubah kunci jawaban setelah asesmen berlangsung tanpa prosedur resmi.

## 5.3 Proktor

Proktor dapat:
- Memantau peserta.
- Melihat status sesi.
- Melihat catatan pelanggaran.
- Membantu menangani gangguan ujian.

Proktor tidak boleh mengubah nilai atau kunci jawaban.

## 5.4 Peserta

Peserta hanya dapat:
- Melihat data akun sendiri.
- Melihat asesmen yang ditugaskan.
- Memulai sesi ujian yang diizinkan.
- Mengirim jawaban milik sendiri.
- Melihat hasil yang telah dipublikasikan.

Peserta tidak boleh mengakses jawaban peserta lain.

# 6. ROW LEVEL SECURITY (RLS)

RLS wajib diaktifkan pada seluruh tabel yang dapat diakses melalui API Supabase.

Ketentuan:

1. Peserta hanya dapat membaca profil dan data miliknya.
2. Peserta hanya dapat mengakses sesi ujian miliknya.
3. Guru hanya dapat mengakses asesmen sesuai penugasan.
4. Proktor hanya dapat memantau sesuai kewenangan.
5. Admin memiliki akses sesuai kebijakan administrasi.
6. Pengguna tidak boleh mengubah role sendiri.
7. Pengguna tidak boleh membaca kunci jawaban secara langsung.

Setiap tabel baru harus memiliki kebijakan RLS yang sesuai sebelum digunakan.

Jangan menganggap RLS aman hanya karena tabel telah mengaktifkan fitur tersebut. Kebijakan SELECT, INSERT, UPDATE, dan DELETE harus diuji secara terpisah.

# 7. PERLINDUNGAN KUNCI JAWABAN

Kunci jawaban merupakan informasi rahasia.

Ketentuan:

- Kunci jawaban hanya disimpan di database.
- Kunci jawaban tidak boleh dikirim saat soal diberikan kepada peserta.
- Penilaian pilihan ganda dilakukan di backend.
- Frontend hanya menerima informasi yang diperlukan untuk mengerjakan soal.
- Endpoint monitoring tidak boleh mengembalikan kunci jawaban.
- Endpoint hasil tidak boleh membocorkan data peserta lain.

Contoh data yang boleh diterima peserta:

```json
{
  "id": "question-id",
  "question_type": "mcq",
  "question_text": "Contoh pertanyaan?",
  "options": [
    {
      "id": "option-a",
      "option_label": "A",
      "option_text": "Pilihan pertama"
    }
  ]
}
```

Contoh data yang tidak boleh dikirim kepada peserta:

```json
{
  "is_correct": true,
  "answer_key": "A"
}
```

# 8. KEAMANAN SESI UJIAN

Setiap sesi ujian harus memiliki identitas unik.

Backend wajib memeriksa:

- Identitas peserta.
- Kepemilikan sesi.
- Status sesi.
- Jadwal ujian.
- Batas waktu.
- Penugasan ujian.
- Token ujian jika digunakan.

Peserta tidak boleh mengirim jawaban untuk sesi milik peserta lain.

Waktu ujian harus ditentukan dan divalidasi oleh server, bukan hanya mengandalkan jam perangkat peserta.

# 9. PERLINDUNGAN JAWABAN

Jawaban sementara disimpan menggunakan IndexedDB.

Ketentuan:

1. Jawaban lokal harus dikaitkan dengan identitas sesi.
2. Data lokal harus divalidasi sebelum digunakan kembali.
3. Jawaban akhir harus diverifikasi backend.
4. Backend harus memeriksa apakah soal termasuk dalam sesi.
5. Backend harus memeriksa apakah pilihan jawaban benar-benar milik soal.
6. Pengumpulan jawaban harus mencegah duplikasi dan manipulasi.
7. Status pengumpulan harus dapat diverifikasi dari server.

IndexedDB bukan penyimpanan yang sepenuhnya aman. Pengguna yang menguasai perangkat dapat memodifikasi data lokal. Karena itu, data lokal tidak boleh menjadi dasar tunggal penilaian.

# 10. KEAMANAN ANTI-CHEATING

Sistem dapat mencatat kejadian seperti:

- Keluar dari mode layar penuh.
- Berpindah tab.
- Halaman kehilangan fokus.
- Percobaan membuka halaman lain yang dapat dideteksi browser.

Ketentuan:

1. Catat jenis kejadian.
2. Catat waktu kejadian.
3. Kaitkan kejadian dengan sesi peserta.
4. Tampilkan catatan kepada proktor.
5. Terapkan kebijakan sekolah untuk tindak lanjut.

Batas toleransi yang direncanakan adalah maksimal tiga insiden.

**Catatan penting:** Browser tidak dapat mendeteksi semua aktivitas di perangkat. Deteksi tab dan fullscreen bukan sistem anti-cheating yang sempurna. Kejadian yang tercatat juga tidak selalu membuktikan kecurangan.

# 11. KEAMANAN API

Setiap endpoint backend wajib:

- Memeriksa metode HTTP.
- Memvalidasi token.
- Memeriksa role.
- Memvalidasi request body.
- Memvalidasi kepemilikan data.
- Membatasi ukuran input.
- Menggunakan pesan error yang aman.
- Menerapkan rate limiting pada endpoint sensitif.
- Menghindari kebocoran data melalui log.

Endpoint sensitif:

- auth-login
- admin-create-account
- exam-start
- exam-sync
- exam-submit
- exam-monitor
- exam-grade
- import-students
- import-questions

Operasi penting seperti pengumpulan jawaban dan penilaian harus dirancang agar konsisten meskipun terjadi permintaan bersamaan atau gangguan koneksi.

# 12. CORS DAN KOMUNIKASI

CORS harus membatasi origin yang diperbolehkan.

Contoh origin produksi:

```text
https://cbt-asts.pages.dev
```

Ketentuan:

- Gunakan domain produksi yang benar.
- Jangan mengizinkan origin sembarang pada produksi.
- Jangan menganggap CORS sebagai pengganti autentikasi.
- Gunakan HTTPS untuk seluruh komunikasi aplikasi.

# 13. KEAMANAN DATA PRIBADI

Data peserta hanya boleh digunakan untuk kebutuhan pendidikan dan asesmen.

Ketentuan:

1. Batasi akses data berdasarkan peran.
2. Jangan menampilkan password.
3. Jangan membagikan data peserta tanpa kewenangan.
4. Jangan menyimpan data pribadi yang tidak diperlukan.
5. Batasi masa penyimpanan sesuai kebijakan sekolah.
6. Lakukan pencadangan secara teratur.
7. Lindungi file ekspor nilai.

# 14. AUDIT LOG

Aktivitas penting harus dicatat.

Contoh aktivitas:

- Login.
- Pembuatan akun.
- Perubahan data peserta.
- Perubahan jadwal ujian.
- Perubahan soal.
- Pengumpulan jawaban.
- Koreksi esai.
- Perubahan nilai.
- Penonaktifan akun.

Audit log sebaiknya memuat:
- Pengguna.
- Jenis aktivitas.
- Waktu kejadian.
- Objek yang diubah.
- Ringkasan perubahan yang relevan.

Jangan mencatat password, access token, refresh token, atau secret lainnya.

# 15. BACKUP DAN PEMULIHAN

Admin harus memiliki prosedur pencadangan.

Data yang perlu diperhatikan:
- Data peserta.
- Data kelas.
- Data guru.
- Data mata pelajaran.
- Bank soal.
- Pengaturan ujian.
- Jawaban.
- Hasil asesmen.
- Audit log.

Backup harus disimpan di lokasi yang aman dan diuji proses pemulihannya.

Jangan menganggap backup berhasil hanya karena file telah dibuat. Lakukan pengujian restore secara berkala.

# 16. PENGUJIAN KEAMANAN SEBELUM PRODUKSI

Sebelum aplikasi digunakan, lakukan pengujian berikut:

- [ ] Peserta tidak dapat membuka dashboard admin.
- [ ] Peserta tidak dapat membuka data peserta lain.
- [ ] Peserta tidak dapat membaca kunci jawaban.
- [ ] Peserta tidak dapat mengirim jawaban ke sesi orang lain.
- [ ] Guru hanya dapat mengakses asesmen yang ditugaskan.
- [ ] Proktor tidak dapat mengubah nilai.
- [ ] Pengguna tidak dapat mengubah role sendiri.
- [ ] Token tidak valid ditolak.
- [ ] Sesi kedaluwarsa tidak menerima jawaban baru.
- [ ] Request dengan data tidak valid ditolak.
- [ ] Rate limiting endpoint sensitif berfungsi.
- [ ] Service role key tidak terdapat pada bundle frontend.
- [ ] RLS telah diuji untuk setiap tabel.
- [ ] Pengumpulan jawaban tahan terhadap request ganda.
- [ ] Backup dapat dipulihkan.
- [ ] CORS hanya menerima origin yang diizinkan.

# 17. PENANGANAN INSIDEN

Jika terjadi dugaan kebocoran atau penyalahgunaan:

1. Catat waktu kejadian.
2. Identifikasi akun dan layanan yang terdampak.
3. Batasi akses yang berisiko.
4. Rotasi secret yang diduga bocor.
5. Periksa audit log.
6. Periksa aktivitas database dan API.
7. Pulihkan layanan secara aman.
8. Dokumentasikan tindakan perbaikan.
9. Laporkan kepada pihak sekolah yang berwenang.

# 18. KETENTUAN AKHIR

Dokumen ini menjadi acuan keamanan pengembangan dan operasional CBT ASTS.

Setiap perubahan arsitektur, database, endpoint, dan hak akses harus ditinjau kembali dari sisi keamanan.

Sistem tidak boleh digunakan untuk asesmen resmi sebelum pengujian keamanan dan pengujian operasional selesai dilakukan.

---

**CBT ASTS SMK Muhammadiyah 3 Wates**  
Tahun Pelajaran 2026/2027
