RUANG OPINI — PEMBARUAN KIRIMAN MASYARAKAT

Isi:
1. kirim-berita.html
   Ganti file halaman formulir publik yang lama.
2. assets/js/public-submit.js
   Ganti file JS formulir publik yang lama.
3. submission-admin.js
   Tambahkan file ini ke assets/js/ lalu muat SETELAH admin.js di HTML Master Admin.
   Contoh:
   <script src="assets/js/admin.js"></script>
   <script src="assets/js/submission-admin.js"></script>
4. SQL-KIRIMAN-MASYARAKAT.sql
   Jalankan sekali di Supabase SQL Editor.

Catatan:
- Upload foto menggunakan bucket ruang-opini-media.
- Foto maksimum 5 MB, JPG/PNG/WebP.
- Kiriman yang disetujui dapat dijadikan artikel berstatus Draft.
- Kiriman asli tetap tersimpan dan dihubungkan melalui article_id.
- Hapus kiriman hanya ditampilkan untuk Super Admin.
- Kebijakan RLS tabel submissions dan articles tetap harus mengizinkan operasi sesuai peran.
- Uji di staging atau dengan satu kiriman percobaan sebelum digunakan publik.
