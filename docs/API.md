
# DOKUMENTASI API CBT ASTS

## SMK Muhammadiyah 3 Wates

| Informasi | Keterangan |
|---|---|
| Sistem | CBT ASTS |
| Versi API | 1.0.0 |
| Backend | Supabase Edge Functions |
| Metode | HTTPS |
| Format | JSON |
| Autentikasi | Bearer Token |

---

# 1. Base URL

Semua API menggunakan alamat dasar Supabase Functions:

```text
https://PROJECT_REF.supabase.co/functions/v1/
```

Ganti `PROJECT_REF` dengan Project Reference Supabase milik sekolah.

Contoh:

```text
https://abcdefgh.supabase.co/functions/v1/
```

Alamat tersebut hanya contoh.

---

# 2. Autentikasi API

Endpoint yang memerlukan login harus menggunakan access token Supabase.

Header:

```http
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json
```

Access token diperoleh setelah proses login berhasil.

Jangan pernah mengirim Service Role Key dari browser.

## Role pengguna

| Role | Hak akses |
|---|---|
| admin | Pengelolaan sistem |
| teacher | Pengelolaan penilaian |
| proctor | Monitoring peserta |
| student | Mengikuti ujian |

Setiap endpoint harus memeriksa role pengguna di sisi server.

---

# 3. Daftar Endpoint

| No | Endpoint | Metode | Akses |
|---|---|---|---|
| 1 | auth-login | POST | Publik |
| 2 | admin-create-account | POST | Admin |
| 3 | exam-start | POST | Siswa |
| 4 | exam-sync | POST | Siswa |
| 5 | exam-submit | POST | Siswa |
| 6 | exam-monitor | POST | Admin/Proktor |
| 7 | exam-grade | POST | Admin/Guru |
| 8 | import-students | POST | Admin |
| 9 | import-questions | POST | Admin |

---

# 4. Login Pengguna

## Endpoint

```text
POST /auth-login
```

Digunakan untuk login siswa dan petugas.

## Request siswa

```json
{
  "username": "20260001",
  "password": "PasswordPeserta"
}
```

## Request petugas

```json
{
  "email": "admin@sekolah.sch.id",
  "password": "PasswordAdmin"
}
```

## Respons berhasil

```json
{
  "success": true,
  "access_token": "ACCESS_TOKEN",
  "refresh_token": "REFRESH_TOKEN",
  "profile": {
    "id": "UUID",
    "full_name": "Nama Pengguna",
    "role": "student"
  }
}
```

Catatan: Bentuk respons aktual harus mengikuti implementasi `auth-login/index.ts`.

---

# 5. Membuat Akun

## Endpoint

```text
POST /admin-create-account
```

Akses: Admin.

Digunakan untuk membuat akun siswa atau petugas.

Contoh request:

```json
{
  "email": "siswa@sekolah.sch.id",
  "password": "PasswordAwal123",
  "full_name": "Nama Siswa",
  "role": "student"
}
```

Respons dan field yang diwajibkan mengikuti implementasi Edge Function.

---

# 6. Memulai Ujian

## Endpoint

```text
POST /exam-start
```

Akses: Siswa.

Digunakan untuk memeriksa penugasan dan membuat sesi ujian.

Contoh request:

```json
{
  "exam_id": "UUID_UJIAN",
  "token": "ASTS2026"
}
```

Token dapat dikosongkan jika ujian tidak mewajibkan token.

Proses server:

1. Memverifikasi identitas siswa.
2. Memeriksa status siswa.
3. Memeriksa jadwal ujian.
4. Memeriksa penugasan.
5. Memvalidasi token jika diwajibkan.
6. Membuat sesi ujian.
7. Mengacak soal dan opsi.
8. Menyimpan urutan soal.
9. Mengirim soal tanpa kunci jawaban.

Contoh struktur respons konseptual:

```json
{
  "success": true,
  "session_id": "UUID_SESI",
  "questions": [
    {
      "id": "UUID_SOAL",
      "question_type": "mcq",
      "question_text": "Contoh pertanyaan?",
      "points": 2,
      "options": [
        {
          "id": "UUID_OPSI_A",
          "label": "A",
          "text": "Pilihan A"
        }
      ]
    }
  ]
}
```

Jangan mengirim field `is_correct` kepada peserta.

---

# 7. Sinkronisasi Sesi

## Endpoint

```text
POST /exam-sync
```

Akses: Siswa.

Heartbeat dikirim setiap 20 detik.

Contoh request:

```json
{
  "session_id": "UUID_SESI"
}
```

Fungsi:

- Memverifikasi sesi.
- Memperbarui aktivitas peserta.
- Memeriksa batas waktu.
- Mengembalikan sisa waktu.

Contoh respons konseptual:

```json
{
  "success": true,
  "status": "in_progress",
  "remaining_seconds": 2400
}
```

Heartbeat bukan tempat untuk mengirim seluruh jawaban sementara.

---

# 8. Mengumpulkan Jawaban

## Endpoint

```text
POST /exam-submit
```

Akses: Siswa.

Digunakan untuk mengirim jawaban final.

Contoh request:

```json
{
  "session_id": "UUID_SESI",
  "answers": [
    {
      "question_id": "UUID_SOAL_1",
      "selected_option_id": "UUID_OPSI_A",
      "answer_text": null
    },
    {
      "question_id": "UUID_SOAL_2",
      "selected_option_id": null,
      "answer_text": "Jawaban uraian peserta."
    }
  ]
}
```

Proses server:

1. Memverifikasi peserta.
2. Memverifikasi kepemilikan sesi.
3. Memeriksa status sesi.
4. Memeriksa batas waktu.
5. Memvalidasi ID soal.
6. Memvalidasi pilihan jawaban.
7. Mengoreksi pilihan ganda.
8. Menyimpan jawaban esai.
9. Menandai sesi selesai.
10. Memperbarui hasil penilaian.

Jawaban final harus disimpan secara konsisten melalui transaksi database.

---

# 9. Monitoring Peserta

## Endpoint

```text
POST /exam-monitor
```

Akses: Admin dan Proktor.

Contoh request:

```json
{
  "exam_id": "UUID_UJIAN"
}
```

Data monitoring dapat mencakup:

- Nama peserta.
- NIS.
- Kelas.
- Status ujian.
- Progres pengerjaan.
- Sisa waktu.
- Aktivitas terakhir.
- Jumlah pelanggaran.

Contoh tampilan status:

| Status | Arti |
|---|---|
| Online | Heartbeat masih baru |
| Offline | Heartbeat melewati ambang waktu |
| In Progress | Sedang mengerjakan |
| Submitted | Sudah mengumpulkan |
| Expired | Waktu habis |

Interval polling dashboard yang disarankan adalah 10–20 detik, dengan mempertimbangkan kapasitas backend.

---

# 10. Koreksi Esai

## Endpoint

```text
POST /exam-grade
```

Akses: Guru atau Admin sesuai kewenangan.

Contoh request:

```json
{
  "answer_id": "UUID_JAWABAN",
  "score": 8,
  "feedback": "Jawaban sudah tepat dan cukup lengkap."
}
```

Server harus memastikan:

- Jawaban berasal dari ujian yang telah selesai.
- Soal merupakan jenis esai.
- Guru memiliki kewenangan menilai.
- Nilai tidak melebihi bobot soal.
- Identitas penilai tercatat.

Setelah koreksi, hasil akhir peserta harus diperbarui.

---

# 11. Impor Data Siswa

## Endpoint

```text
POST /import-students
```

Akses: Admin.

Contoh request:

```json
{
  "students": [
    {
      "nis": "20260001",
      "full_name": "Nama Siswa",
      "username": "20260001",
      "password": "PasswordAwal123",
      "class_name": "X TJKT 1",
      "email": "siswa@sekolah.sch.id"
    }
  ]
}
```

Fungsi:

- Memvalidasi data siswa.
- Memeriksa duplikasi NIS.
- Memeriksa username.
- Memeriksa kelas.
- Membuat akun autentikasi.
- Membuat profil.
- Menyimpan data siswa.

Batas impor sesuai konfigurasi fungsi server.

Password awal harus dibagikan secara aman dan diganti oleh peserta setelah login pertama jika mekanisme penggantian password telah diaktifkan.

---

# 12. Impor Soal

## Endpoint

```text
POST /import-questions
```

Akses: Admin.

Contoh request:

```json
{
  "examId": "UUID_UJIAN",
  "questions": [
    {
      "question_type": "mcq",
      "question_text": "Contoh soal pilihan ganda?",
      "points": 2,
      "correct_option": "A",
      "options": [
        {
          "label": "A",
          "text": "Pilihan A"
        },
        {
          "label": "B",
          "text": "Pilihan B"
        },
        {
          "label": "C",
          "text": "Pilihan C"
        },
        {
          "label": "D",
          "text": "Pilihan D"
        },
        {
          "label": "E",
          "text": "Pilihan E"
        }
      ]
    },
    {
      "question_type": "essay",
      "question_text": "Jelaskan fungsi jaringan komputer.",
      "points": 10,
      "essay_rubric": "Ketepatan konsep dan kelengkapan penjelasan."
    }
  ]
}
```

Batas impor: 1.000 soal per request.

Format file Excel dan konversinya ditangani frontend sebelum JSON dikirim ke endpoint ini.

---

# 13. Format Respons dan Error

Gunakan HTTP status code yang sesuai.

| Kode | Keterangan |
|---|---|
| 200 | Berhasil |
| 201 | Data dibuat |
| 400 | Request tidak valid |
| 401 | Belum login atau token tidak valid |
| 403 | Tidak memiliki hak akses |
| 404 | Data tidak ditemukan |
| 409 | Konflik data atau status |
| 429 | Terlalu banyak request |
| 500 | Kesalahan server |

Format respons standar yang direkomendasikan:

```json
{
  "success": true,
  "message": "Operasi berhasil.",
  "data": {},
  "timestamp": "2026-12-08T10:00:00Z"
}
```

Struktur aktual setiap endpoint harus diselaraskan dengan implementasinya. Jangan menganggap seluruh endpoint saat ini sudah menggunakan format respons yang sama.

---

# 14. Keamanan API

Ketentuan:

1. Semua komunikasi menggunakan HTTPS.
2. Token harus diverifikasi server.
3. Role harus diperiksa di server.
4. Validasi semua input.
5. Batasi ukuran request.
6. Terapkan rate limiting.
7. Jangan mengirim kunci jawaban ke browser.
8. Jangan mengekspos Service Role Key.
9. Gunakan transaksi untuk proses penting.
10. Catat aktivitas administratif.

---

# 15. Catatan Integrasi

Dokumentasi ini merupakan kontrak API yang dituju.

Sebelum frontend dihubungkan, periksa kesesuaian:

- Nama parameter.
- Nama kolom database.
- Bentuk request.
- Bentuk respons.
- Status HTTP.
- Hak akses.
- Penanganan error.

Dokumentasi bukan bukti bahwa seluruh endpoint telah diuji.

**Status:** Dokumentasi API awal CBT ASTS.
