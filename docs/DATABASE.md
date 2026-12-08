
# DOKUMENTASI DATABASE CBT ASTS

## SMK Muhammadiyah 3 Wates

| Informasi | Keterangan |
|---|---|
| Sistem | CBT ASTS |
| Tahun Pelajaran | 2026/2027 |
| Semester | Genap |
| Database | PostgreSQL |
| Backend | Supabase |
| Target Peserta | 300 peserta bersamaan |

---

# 1. Gambaran Umum

Database CBT ASTS menggunakan PostgreSQL melalui Supabase.

Database berfungsi menyimpan:

1. Data pengguna.
2. Data siswa.
3. Data guru.
4. Data kelas.
5. Data mata pelajaran.
6. Data ujian.
7. Bank soal.
8. Sesi ujian.
9. Jawaban peserta.
10. Hasil penilaian.
11. Pelanggaran peserta.
12. Aktivitas sistem.

Jawaban sementara peserta disimpan di browser menggunakan IndexedDB.

Jawaban final dikirim ke Supabase ketika peserta mengumpulkan ujian.

---

# 2. Daftar Tabel Database

Rancangan inti terdiri dari 20 tabel.

| No | Nama Tabel | Fungsi |
|---|---|---|
| 1 | profiles | Identitas dan role pengguna |
| 2 | academic_years | Tahun pelajaran |
| 3 | classes | Data kelas |
| 4 | rooms | Data ruang ujian |
| 5 | students | Data peserta didik |
| 6 | subjects | Data mata pelajaran |
| 7 | teacher_subjects | Relasi guru dan mapel |
| 8 | room_proctors | Penugasan proktor |
| 9 | exams | Pengaturan ujian |
| 10 | questions | Bank soal |
| 11 | question_options | Pilihan jawaban |
| 12 | exam_assignments | Penugasan ujian |
| 13 | exam_sessions | Sesi pengerjaan |
| 14 | exam_question_orders | Urutan soal peserta |
| 15 | exam_option_orders | Urutan opsi peserta |
| 16 | exam_answers | Jawaban dan penilaian |
| 17 | exam_results | Rekap nilai akhir |
| 18 | exam_violations | Riwayat pelanggaran |
| 19 | session_heartbeats | Aktivitas koneksi peserta |
| 20 | audit_logs | Riwayat aktivitas sistem |

Nama dan kolom aktual wajib dicocokkan dengan file migration SQL sebelum deployment.

---

# 3. Penjelasan Tabel

## 3.1 profiles

Menyimpan identitas seluruh pengguna aplikasi.

Pengguna terdiri dari:

- Admin
- Guru
- Proktor
- Siswa

Informasi yang dikelola:

- ID pengguna.
- Nama lengkap.
- Email.
- Nomor telepon.
- Role.
- Status aktif.

Tabel ini berhubungan dengan Supabase Authentication.

## 3.2 academic_years

Menyimpan tahun pelajaran.

Contoh:

| Tahun Pelajaran | Semester | Status |
|---|---|---|
| 2026/2027 | Genap | Aktif |

## 3.3 classes

Menyimpan data rombongan belajar.

Contoh:

| Kelas | Tingkat | Program Keahlian |
|---|---|---|
| X TJKT 1 | X | TJKT |
| X DKV 1 | X | DKV |
| XI TJKT 1 | XI | TJKT |
| XII TJKT 1 | XII | TJKT |

## 3.4 rooms

Menyimpan ruang pelaksanaan ujian.

Data yang dapat dikelola:

- Nama ruang.
- Kapasitas.
- Lokasi.
- Status ruang.

## 3.5 students

Menyimpan data peserta didik.

Data utama:

- NIS.
- ID profil.
- Kelas.
- Username.
- Status aktif.

Data autentikasi tetap dikelola Supabase Auth.

## 3.6 subjects

Menyimpan daftar mata pelajaran.

Contoh:

- Dasar-Dasar TJKT.
- Informatika.
- Matematika.
- Bahasa Indonesia.
- Bahasa Inggris.
- Pendidikan Pancasila.

## 3.7 teacher_subjects

Menghubungkan guru dengan mata pelajaran yang diampu.

Satu guru dapat mengampu lebih dari satu mata pelajaran.

Satu mata pelajaran juga dapat diajar oleh beberapa guru.

## 3.8 room_proctors

Menghubungkan proktor dengan ruang ujian.

Digunakan untuk menentukan petugas yang bertanggung jawab melakukan monitoring.

## 3.9 exams

Menyimpan pengaturan ujian.

Data yang dikelola meliputi:

- Nama ujian.
- Mata pelajaran.
- Jadwal mulai.
- Jadwal selesai.
- Durasi.
- Token.
- Status aktif.
- Pengacakan soal.
- Pengacakan opsi.
- Pengaturan ujian.

## 3.10 questions

Menyimpan pertanyaan.

Jenis soal:

- Pilihan ganda.
- Esai.

Data soal dapat meliputi:

- Teks pertanyaan.
- Media pertanyaan.
- Bobot nilai.
- Rubrik esai.
- Status aktif.

## 3.11 question_options

Menyimpan opsi jawaban pilihan ganda.

Contoh:

| Label | Isi |
|---|---|
| A | Jawaban A |
| B | Jawaban B |
| C | Jawaban C |
| D | Jawaban D |
| E | Jawaban E |

Kunci jawaban disimpan di sisi database dan tidak boleh diberikan kepada browser peserta.

## 3.12 exam_assignments

Menyimpan penugasan ujian kepada peserta.

Contoh:

- Ujian ASTS Matematika untuk kelas X.
- Ujian ASTS Bahasa Indonesia untuk kelas XI.
- Ujian ASTS Dasar-Dasar TJKT untuk peserta tertentu.

## 3.13 exam_sessions

Menyimpan sesi ujian peserta.

Data penting:

- Peserta.
- Ujian.
- Waktu mulai.
- Batas waktu.
- Status pengerjaan.
- Jumlah pelanggaran.
- Aktivitas terakhir.

Status sesi dapat berupa:

- not_started
- in_progress
- submitted
- expired

Nilai status yang benar harus mengikuti enum pada migration.

## 3.14 exam_question_orders

Menyimpan urutan soal yang diberikan kepada setiap peserta.

Tujuannya agar pengacakan tetap konsisten ketika peserta berpindah soal atau memuat ulang halaman.

## 3.15 exam_option_orders

Menyimpan urutan opsi jawaban untuk setiap peserta.

Pengacakan opsi tidak boleh mengubah hubungan antara opsi dan kunci jawaban.

## 3.16 exam_answers

Menyimpan jawaban final peserta.

Data dapat meliputi:

- ID sesi.
- ID soal.
- Pilihan peserta.
- Jawaban esai.
- Status benar atau salah.
- Nilai yang diperoleh.
- Catatan guru.
- Identitas penilai.

## 3.17 exam_results

Menyimpan rekap nilai peserta.

Informasi yang dikelola:

- Nilai pilihan ganda.
- Nilai esai.
- Nilai akhir.
- Status penilaian.
- Waktu penyelesaian.

Nilai akhir harus dihitung berdasarkan aturan penilaian ujian yang ditetapkan sekolah.

## 3.18 exam_violations

Menyimpan riwayat pelanggaran.

Contoh kejadian:

- Berpindah tab.
- Keluar dari halaman ujian.
- Keluar dari mode layar penuh.
- Kehilangan fokus halaman.

Sistem menggunakan batas toleransi maksimal 3 pelanggaran sesuai pengaturan asesmen.

## 3.19 session_heartbeats

Menyimpan informasi aktivitas koneksi peserta.

Heartbeat dikirim setiap 20 detik.

Informasi ini digunakan untuk memperkirakan status:

- Online.
- Offline.
- Tidak aktif.

Heartbeat bukan bukti mutlak bahwa peserta sedang mengerjakan ujian.

## 3.20 audit_logs

Menyimpan riwayat aktivitas penting.

Contoh:

- Login.
- Pembuatan akun.
- Perubahan data siswa.
- Perubahan jadwal.
- Impor soal.
- Koreksi esai.
- Pengumpulan hasil ujian.

---

# 4. Hubungan Antartabel

Gambaran relasi utama:

```text
profiles
   |
   +---- students
   |
   +---- teacher_subjects
   |
   +---- room_proctors

academic_years
   |
   +---- classes
   |
   +---- exams

classes
   |
   +---- students

subjects
   |
   +---- teacher_subjects
   |
   +---- exams

exams
   |
   +---- questions
   |       |
   |       +---- question_options
   |
   +---- exam_assignments
   |
   +---- exam_sessions
           |
           +---- exam_question_orders
           |
           +---- exam_option_orders
           |
           +---- exam_answers
           |
           +---- exam_results
           |
           +---- exam_violations
           |
           +---- session_heartbeats
```

Diagram ini menggambarkan hubungan konseptual. Foreign key aktual harus mengikuti migration.

---

# 5. Alur Data Peserta

## 5.1 Login

1. Peserta memasukkan username dan password.
2. Backend memverifikasi akun.
3. Backend mengambil profil peserta.
4. Sistem menampilkan identitas peserta.
5. Peserta memilih ujian yang tersedia.

## 5.2 Memulai Ujian

1. Peserta memasukkan token jika diwajibkan.
2. Backend memeriksa jadwal dan penugasan.
3. Sistem membuat sesi ujian.
4. Backend mengacak soal dan opsi.
5. Urutan soal disimpan di database.
6. Browser menerima soal tanpa kunci jawaban.

## 5.3 Mengerjakan Soal

1. Peserta menjawab soal.
2. Jawaban sementara disimpan di IndexedDB.
3. Sistem memperbarui status pengerjaan lokal.
4. Heartbeat dikirim setiap 20 detik.
5. Jika browser dimuat ulang, sistem mencoba memulihkan jawaban lokal.

Jawaban sementara tidak dikirim ke database setiap kali peserta memilih opsi.

## 5.4 Mengumpulkan Ujian

1. Peserta menekan tombol selesai.
2. Browser mengirim jawaban final.
3. Backend memeriksa kepemilikan sesi.
4. Backend memeriksa batas waktu.
5. Backend memvalidasi ID soal dan opsi.
6. Backend mengoreksi pilihan ganda.
7. Jawaban esai disimpan untuk dikoreksi guru.
8. Sesi ditandai selesai.
9. Hasil penilaian diperbarui.

Operasi penting ini perlu dibuat atomik menggunakan transaksi database.

---

# 6. Relasi dengan IndexedDB

IndexedDB digunakan untuk penyimpanan sementara di perangkat peserta.

Data lokal dapat mencakup:

- ID sesi.
- ID soal.
- Urutan soal.
- Jawaban pilihan ganda.
- Jawaban esai.
- Waktu penyimpanan lokal.
- Status sinkronisasi.

Contoh:

```text
IndexedDB
   |
   +---- exam_session
   |
   +---- question_order
   |
   +---- answer_drafts
   |
   +---- sync_status
```

IndexedDB bukan pengganti database server.

Jika perangkat rusak, data lokal terhapus, atau browser tidak dapat diakses, jawaban yang belum dikirim dapat hilang.

Sistem perlu memberi peringatan jika peserta memiliki jawaban lokal yang belum berhasil dikumpulkan.

---

# 7. Keamanan Database

Ketentuan keamanan:

1. Aktifkan Row Level Security.
2. Jangan memberikan akses langsung ke kunci jawaban kepada peserta.
3. Gunakan Edge Functions untuk operasi sensitif.
4. Validasi role setiap request.
5. Periksa kepemilikan sesi.
6. Batasi akses data berdasarkan pengguna.
7. Gunakan transaksi untuk proses penting.
8. Simpan audit log.
9. Jangan menaruh Service Role Key di frontend.
10. Lakukan backup berkala.

---

# 8. Indeks dan Performa

Untuk mendukung target 300 peserta bersamaan, perhatikan indeks pada kolom yang sering digunakan untuk pencarian.

Contoh kandidat indeks:

- students.nis
- students.username
- students.profile_id
- exam_assignments.exam_id
- exam_assignments.student_id
- exam_sessions.exam_id
- exam_sessions.student_id
- exam_answers.session_id
- exam_answers.question_id
- exam_violations.session_id
- session_heartbeats.session_id

Indeks aktual harus dibuat berdasarkan struktur kolom dan pola query.

Hindari mengambil semua data soal dan jawaban secara berulang jika tidak diperlukan.

Lakukan pengujian beban sebelum digunakan untuk ujian sesungguhnya.

---

# 9. Kebijakan Penyimpanan

Rekomendasi:

| Data | Kebijakan |
|---|---|
| Data siswa | Disimpan selama diperlukan sekolah |
| Data ujian | Diarsipkan per semester |
| Bank soal | Dapat digunakan kembali sesuai izin |
| Jawaban peserta | Dipertahankan sesuai kebijakan arsip |
| Hasil ujian | Diarsipkan |
| Audit log | Dipertahankan sesuai kebijakan keamanan |

Lama penyimpanan ditetapkan oleh sekolah.

---

# 10. Catatan Pengembangan

Dokumentasi ini merupakan peta konseptual database.

Sebelum produksi, lakukan pemeriksaan konsistensi antara:

- `001_initial_schema.sql`
- `002_auth_accounts.sql`
- `003_security_policies.sql`
- Semua Supabase Edge Functions.
- Semua frontend services.

Jangan menganggap nama kolom yang dijelaskan di dokumen ini otomatis sudah tersedia di database.

Setiap perubahan struktur harus dibuat sebagai migration SQL baru dan diuji terlebih dahulu.

**Status:** Dokumentasi rancangan database CBT ASTS.
