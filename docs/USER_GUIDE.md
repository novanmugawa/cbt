
# PANDUAN PENGGUNA CBT ASTS

## SMK Muhammadiyah 3 Wates

**Tahun Pelajaran:** 2026/2027  
**Semester:** Genap  
**Nama Sistem:** CBT ASTS  
**Platform:** Cloudflare Pages dan Supabase

---

# 1. PENGENALAN

CBT ASTS merupakan sistem Computer Based Test untuk pelaksanaan Asesmen Sumatif Tengah Semester di SMK Muhammadiyah 3 Wates.

Sistem dirancang untuk digunakan melalui:
- Komputer desktop.
- Laptop.
- Tablet.
- Smartphone Android.

Sistem memiliki empat jenis pengguna:

1. Peserta didik.
2. Admin.
3. Guru.
4. Proktor.

Hak akses setiap pengguna dibatasi berdasarkan perannya.

---

# 2. PANDUAN PESERTA DIDIK

## 2.1 Membuka Aplikasi

1. Buka browser Google Chrome atau browser yang direkomendasikan sekolah.
2. Masukkan alamat aplikasi CBT ASTS.
3. Tunggu sampai halaman login muncul.
4. Pastikan koneksi internet stabil.

## 2.2 Login Peserta

1. Pilih menu Peserta Asesmen.
2. Masukkan username atau NIS sesuai ketentuan sekolah.
3. Masukkan password.
4. Klik tombol Login.
5. Tunggu proses verifikasi.

Apabila login gagal:
- Periksa kembali username.
- Periksa password.
- Pastikan Caps Lock tidak aktif.
- Hubungi admin apabila akun terkunci atau tidak ditemukan.

## 2.3 Konfirmasi Identitas

Setelah login berhasil, peserta memeriksa:
- Nama lengkap.
- NIS.
- Kelas.
- Identitas sekolah.

Jika identitas tidak sesuai, jangan melanjutkan ujian. Hubungi petugas.

## 2.4 Memilih Ujian

1. Buka daftar asesmen yang tersedia.
2. Pilih mata pelajaran yang akan dikerjakan.
3. Periksa jadwal dan durasi ujian.
4. Masukkan token jika ujian menggunakan token.
5. Klik tombol Mulai Ujian setelah mendapatkan izin.

Peserta hanya dapat mengikuti ujian yang telah ditugaskan oleh admin.

## 2.5 Membaca Petunjuk Ujian

Sebelum memulai, peserta wajib membaca:
- Jumlah soal.
- Durasi ujian.
- Ketentuan pengerjaan.
- Aturan navigasi soal.
- Ketentuan pengumpulan jawaban.
- Aturan pelanggaran ujian.

## 2.6 Mengerjakan Soal

Pada halaman ujian peserta dapat:
- Membaca soal.
- Memilih jawaban pilihan ganda.
- Mengisi jawaban esai.
- Berpindah ke soal berikutnya.
- Kembali ke soal sebelumnya.
- Melihat nomor soal yang sudah dijawab.
- Melihat nomor soal yang belum dijawab.

Status nomor soal:
- Belum dijawab.
- Sudah dijawab.
- Sedang dibuka.

## 2.7 Penyimpanan Jawaban

Sistem dirancang menggunakan IndexedDB pada browser untuk menyimpan jawaban sementara.

Ketentuan:
1. Jawaban disimpan secara lokal di perangkat.
2. Sinkronisasi status ujian dilakukan secara berkala.
3. Sistem mengirim heartbeat sekitar setiap 20 detik.
4. Jawaban akhir dikirim ke server saat peserta melakukan pengumpulan.
5. Peserta tidak boleh menghapus data browser selama ujian berlangsung.

**Penting:** Penyimpanan lokal bukan pengganti pengumpulan jawaban. Peserta tetap wajib menekan tombol Selesai dan mengirim jawaban ke server.

## 2.8 Timer Ujian

Timer menunjukkan sisa waktu pengerjaan.

Ketentuan:
- Waktu mengikuti batas yang ditetapkan server.
- Jangan mengubah jam perangkat.
- Jangan menutup halaman ujian.
- Jika waktu habis, ikuti instruksi sistem dan petugas.

## 2.9 Mode Layar Penuh

Jika diwajibkan, peserta harus mengaktifkan mode layar penuh.

Peserta dilarang:
- Membuka tab lain.
- Berpindah aplikasi tanpa izin.
- Membuka aplikasi komunikasi.
- Menggunakan perangkat lain untuk mencari jawaban.
- Membagikan soal kepada peserta lain.

Peristiwa yang terdeteksi sistem dapat dicatat sebagai pelanggaran. Pencatatan pelanggaran harus mengikuti kebijakan sekolah.

## 2.10 Mengumpulkan Jawaban

Sebelum mengumpulkan:
1. Periksa kembali semua nomor soal.
2. Pastikan jawaban sudah sesuai.
3. Periksa soal yang belum dijawab.
4. Klik tombol Selesai Ujian.
5. Baca konfirmasi pengumpulan.
6. Klik Ya, Kumpulkan apabila sudah yakin.

Setelah server mengonfirmasi pengumpulan, peserta tidak dapat mengubah jawaban melalui sesi tersebut.

Jangan menutup browser sebelum muncul konfirmasi pengumpulan berhasil.

## 2.11 Melihat Hasil

Hasil ujian dapat dilihat apabila:
- Admin telah mengaktifkan publikasi nilai.
- Guru telah menyelesaikan koreksi esai jika ada.
- Rekap nilai telah tersedia.

---

# 3. PANDUAN ADMIN

## 3.1 Login Admin

1. Buka halaman CBT ASTS.
2. Pilih menu Petugas.
3. Masukkan email dan password admin.
4. Klik Login.
5. Sistem memeriksa hak akses akun.

Admin memiliki akses pengelolaan sistem sesuai kebijakan sekolah.

## 3.2 Dashboard Admin

Dashboard menampilkan informasi seperti:
- Jumlah peserta.
- Jumlah kelas.
- Jumlah guru.
- Jumlah mata pelajaran.
- Jumlah ujian.
- Jumlah soal.
- Jumlah peserta yang sedang ujian.
- Ringkasan hasil asesmen.

Informasi yang tampil bergantung pada data yang sudah tersedia.

## 3.3 Mengelola Data Kelas

Admin dapat:
- Menambahkan kelas.
- Mengubah data kelas.
- Melihat daftar kelas.
- Menonaktifkan kelas yang tidak digunakan.

Periksa nama kelas dan tahun pelajaran sebelum menyimpan.

## 3.4 Mengelola Data Peserta

Admin dapat:
- Menambahkan peserta.
- Mengubah identitas peserta.
- Mengatur kelas.
- Mengaktifkan atau menonaktifkan akun.
- Mengimpor data peserta dari Excel.

Data peserta harus diperiksa sebelum digunakan untuk asesmen.

## 3.5 Mengelola Data Guru

Admin dapat:
- Menambahkan data guru.
- Mengubah identitas guru.
- Mengatur akun guru.
- Mengatur penugasan mata pelajaran.

## 3.6 Mengelola Mata Pelajaran

Data yang perlu disiapkan:
- Kode mata pelajaran.
- Nama mata pelajaran.
- Program keahlian jika diperlukan.
- Status aktif.

## 3.7 Mengelola Bank Soal

Admin dapat menyiapkan soal:
- Pilihan ganda.
- Esai.
- Soal dengan gambar atau media pendukung.

Setiap soal perlu memiliki:
- Pertanyaan.
- Jenis soal.
- Bobot nilai.
- Pilihan jawaban untuk pilihan ganda.
- Kunci jawaban untuk pilihan ganda.
- Rubrik penilaian untuk esai jika diperlukan.

Kunci jawaban hanya boleh diakses melalui proses backend yang berwenang.

## 3.8 Impor Soal

Prosedur impor:
1. Buka menu Bank Soal atau Impor Soal.
2. Unduh template Excel yang disediakan.
3. Isi data soal sesuai format.
4. Periksa tipe soal dan bobot nilai.
5. Periksa kunci jawaban pilihan ganda.
6. Unggah file.
7. Periksa laporan hasil impor.

Jangan mengunggah file yang belum diperiksa.

Dukungan impor DOCX dan TXT perlu dipastikan sudah tersedia pada versi aplikasi yang digunakan.

## 3.9 Mengatur Ujian

Data pengaturan ujian meliputi:
- Nama asesmen.
- Mata pelajaran.
- Tanggal ujian.
- Waktu mulai.
- Waktu selesai.
- Durasi.
- Token ujian jika diperlukan.
- Pengacakan soal.
- Pengacakan pilihan jawaban.
- Penugasan kelas atau peserta.
- Status aktif ujian.

Pastikan jadwal dan penugasan benar sebelum ujian diaktifkan.

## 3.10 Mengelola Akun

Admin bertanggung jawab terhadap:
- Pembuatan akun.
- Pengaturan peran pengguna.
- Pengaktifan akun.
- Penonaktifan akun.
- Penanganan akun bermasalah.

Jangan membagikan password admin kepada pengguna lain.

## 3.11 Melihat Hasil Ujian

Admin dapat melihat rekap hasil apabila data hasil telah diproses.

Informasi yang dapat disiapkan:
- Nama peserta.
- Kelas.
- Mata pelajaran.
- Nilai pilihan ganda.
- Nilai esai.
- Nilai akhir.
- Status ujian.

## 3.12 Ekspor Nilai

1. Buka menu Hasil Ujian.
2. Pilih asesmen.
3. Pilih kelas jika diperlukan.
4. Klik Ekspor Excel.
5. Periksa file hasil ekspor.

Simpan file nilai di tempat yang aman.

---

# 4. PANDUAN GURU

## 4.1 Login Guru

1. Buka aplikasi CBT ASTS.
2. Pilih menu Petugas.
3. Masukkan email dan password.
4. Klik Login.

Guru hanya dapat mengakses fitur sesuai hak akses yang diberikan.

## 4.2 Dashboard Guru

Dashboard guru dapat menampilkan:
- Daftar asesmen yang ditugaskan.
- Mata pelajaran.
- Jumlah peserta.
- Jumlah jawaban esai yang perlu dikoreksi.
- Ringkasan hasil penilaian.

## 4.3 Melihat Daftar Ujian

Guru memilih asesmen sesuai mata pelajaran yang menjadi tanggung jawabnya.

Pastikan asesmen yang dipilih sesuai dengan kelas dan jadwal.

## 4.4 Mengoreksi Jawaban Esai

Langkah koreksi:
1. Buka menu Koreksi Esai.
2. Pilih asesmen.
3. Pilih peserta.
4. Baca pertanyaan dan jawaban peserta.
5. Periksa rubrik penilaian.
6. Masukkan skor sesuai bobot soal.
7. Tambahkan catatan jika diperlukan.
8. Simpan penilaian.

Guru harus memberikan nilai secara objektif dan konsisten.

## 4.5 Analisis Nilai

Analisis dapat mencakup:
- Nilai tertinggi.
- Nilai terendah.
- Rata-rata kelas.
- Distribusi nilai.
- Ketuntasan berdasarkan KKTP.
- Analisis hasil per soal jika data tersedia.

---

# 5. PANDUAN PROKTOR

## 5.1 Login Proktor

1. Buka aplikasi CBT ASTS.
2. Pilih menu Petugas.
3. Masukkan akun proktor.
4. Klik Login.

## 5.2 Dashboard Proktor

Dashboard proktor digunakan untuk memantau:
- Peserta yang sedang ujian.
- Peserta yang belum memulai.
- Peserta yang terputus koneksi.
- Peserta yang telah mengumpulkan jawaban.
- Jumlah pelanggaran yang tercatat.

## 5.3 Monitoring Peserta

Proktor dapat memeriksa:
- Nama peserta.
- Kelas.
- Mata pelajaran.
- Status ujian.
- Waktu mulai.
- Sisa waktu.
- Aktivitas heartbeat.
- Jumlah pelanggaran.

Status online atau offline ditentukan berdasarkan waktu heartbeat terakhir dan batas toleransi yang ditetapkan sistem.

## 5.4 Menangani Pelanggaran

Jika sistem mencatat pelanggaran:
1. Periksa identitas peserta.
2. Periksa jenis dan waktu kejadian.
3. Periksa riwayat pelanggaran.
4. Lakukan verifikasi langsung jika memungkinkan.
5. Catat tindakan yang dilakukan.

Sistem dirancang memiliki batas toleransi maksimal tiga insiden. Tindakan otomatis setelah batas tersebut harus mengikuti kebijakan sekolah dan pengaturan aplikasi yang telah diuji.

Pencatatan otomatis bukan bukti tunggal kecurangan. Proktor harus melakukan verifikasi sebelum mengambil tindakan.

## 5.5 Gangguan Koneksi

Jika peserta mengalami gangguan:
1. Periksa status koneksi peserta.
2. Pastikan perangkat masih menyimpan data lokal.
3. Jangan langsung menghapus data browser.
4. Ikuti prosedur pemulihan sesi yang ditetapkan sekolah.
5. Pastikan jawaban berhasil dikumpulkan sebelum peserta meninggalkan tempat ujian.

---

# 6. TROUBLESHOOTING

## 6.1 Tidak Bisa Login

Kemungkinan penyebab:
- Username salah.
- Password salah.
- Akun belum dibuat.
- Akun dinonaktifkan.
- Koneksi internet bermasalah.

Solusi:
- Periksa data login.
- Hubungi admin.
- Jangan mencoba menggunakan akun peserta lain.

## 6.2 Halaman Ujian Tidak Terbuka

Solusi:
- Periksa koneksi internet.
- Muat ulang halaman hanya setelah mendapat arahan petugas.
- Pastikan jadwal ujian sudah dimulai.
- Hubungi proktor jika masalah berlanjut.

## 6.3 Jawaban Tidak Tersimpan

Solusi:
- Jangan menghapus data browser.
- Jangan menggunakan mode Incognito.
- Periksa apakah browser masih terbuka.
- Laporkan kepada proktor.

## 6.4 Koneksi Terputus

Solusi:
- Periksa Wi-Fi atau jaringan internet.
- Jangan menutup halaman ujian.
- Tunggu koneksi pulih.
- Ikuti instruksi proktor.

## 6.5 Ujian Terhenti

Peserta harus segera melapor kepada proktor. Proktor memeriksa status sesi sebelum memberikan arahan untuk melanjutkan.

## 6.6 Tidak Bisa Mengumpulkan Jawaban

Solusi:
- Periksa koneksi internet.
- Pastikan sesi belum berakhir.
- Jangan menutup browser.
- Laporkan kepada proktor.
- Periksa status pengumpulan melalui sistem.

---

# 7. KEAMANAN DAN KETENTUAN UMUM

Seluruh pengguna wajib:
1. Menjaga kerahasiaan akun.
2. Tidak membagikan password.
3. Tidak menggunakan akun orang lain.
4. Tidak memanipulasi perangkat atau aplikasi.
5. Tidak membagikan soal dan jawaban.
6. Mengikuti tata tertib asesmen sekolah.

Peserta wajib menggunakan perangkat yang telah diizinkan oleh sekolah.

Data jawaban sementara yang disimpan di browser dapat hilang apabila data situs dihapus, browser di-reset, atau perangkat mengalami kerusakan. Karena itu, peserta dan proktor harus mengikuti prosedur pengumpulan dan pemulihan yang telah ditetapkan.

---

# 8. CATATAN IMPLEMENTASI

Panduan ini merupakan panduan operasional yang ditujukan untuk versi sistem CBT ASTS yang direncanakan.

Fitur berikut harus dipastikan telah tersedia dan diuji sebelum panduan dijadikan SOP resmi:
- Login dan manajemen akun.
- Pengelolaan kelas, peserta, guru, dan mata pelajaran.
- Pengelolaan bank soal.
- Pengaturan jadwal dan penugasan ujian.
- IndexedDB dan pemulihan jawaban.
- Sinkronisasi heartbeat.
- Pengumpulan jawaban.
- Koreksi esai.
- Monitoring proktor.
- Pencatatan pelanggaran.
- Ekspor hasil ujian.

Jangan menganggap fitur yang belum diimplementasikan sebagai fitur yang sudah aktif.

---

**CBT ASTS SMK Muhammadiyah 3 Wates**  
Tahun Pelajaran 2026/2027
