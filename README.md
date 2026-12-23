# RUANG OPINI — Suara Pendidikan Indonesia

Paket proyek website media pendidikan dengan frontend GitHub Pages, backend Supabase, Master Admin, dan fondasi delapan karyawan AI. Paket ini dibuat sebagai **fondasi kerja yang dapat dipasang dan dikonfigurasi**, bukan klaim bahwa seluruh layanan eksternal sudah aktif tanpa kredensial.

## 1. Struktur proyek

```text
ruang-opini/
├── index.html, berita.html, artikel.html
├── kirim-berita.html, tentang.html, iklan.html, halaman.html
├── admin.html                 # Master Admin (login, dashboard, editorial modules)
├── assets/
│   ├── css/                 # desain publik dan dashboard
│   ├── js/                  # koneksi Supabase, halaman publik, admin
│   └── img/                 # logo dan ilustrasi lokal
├── supabase/
│   ├── schema.sql           # tabel, indeks, RLS, kuota AI, seed 8 karyawan
│   ├── config.toml
│   └── functions/ai-worker/ # Edge Function pembuatan draf AI
├── DEPLOYMENT-CHECKLIST.md
└── SECURITY.md
```

## 2. Upload ke GitHub Pages

1. Unduh dan ekstrak ZIP di komputer.
2. Buat repository publik bernama `ruangopini` di organisasi GitHub `ruangopini` (atau pilih repository tujuan lain).
3. Upload **seluruh isi folder `ruang-opini`**, bukan ZIP dan bukan folder pembungkusnya. Pastikan `index.html` berada di root repository.
4. Commit perubahan.
5. Buka **Settings → Pages**. Pilih **Deploy from a branch**, branch `main`, folder `/(root)`, lalu Save.
6. Tunggu GitHub Pages menyelesaikan deployment dan buka URL yang ditampilkan GitHub.

## 3. Konfigurasi Supabase

1. Buat project Supabase baru untuk RUANG OPINI.
2. Buka **SQL Editor**, jalankan seluruh isi `supabase/schema.sql` satu kali.
3. Buat akun pertama melalui **Authentication → Users**. Jangan aktifkan public sign-up.
4. Salin UUID user tersebut. Pada SQL Editor jalankan (ganti placeholder dengan UUID akun sebenarnya):

```sql
insert into public.profiles (id, full_name, role, is_active)
values ('UUID-AKUN-ADMIN', 'Master Admin', 'super_admin', true);
```

5. Ambil Project URL dan anon/publishable key dari **Project Settings → API**.
6. Isi `assets/js/config.js` dengan URL dan anon/publishable key. Setelah database siap, ubah `RO_DEMO_MODE` menjadi `false`.
7. Jangan pernah menggunakan `service_role` key pada file frontend atau repository GitHub.
8. Uji login melalui `admin.html`; akun harus ada di Authentication dan memiliki baris aktif di `profiles`.

## 4. Mengaktifkan karyawan AI

Karyawan AI tidak berjalan hanya karena halaman dashboard tampil. Diperlukan provider model dan Edge Function.

1. Siapkan penyedia AI yang kompatibel dengan format OpenAI Chat Completions.
2. Pastikan Supabase CLI tersedia dan login ke project yang benar.
3. Deploy fungsi:

```bash
supabase functions deploy ai-worker
```

4. Atur secrets Edge Function (contoh nama; isi dengan rahasia milik Anda di terminal/Secrets Manager, jangan kirim ke chat dan jangan commit ke Git):

```bash
supabase secrets set AI_API_URL="https://PROVIDER-ANDA/v1/chat/completions" AI_API_KEY="RAHASIA_PROVIDER" AI_MODEL="NAMA_MODEL"
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` disediakan oleh lingkungan Supabase Edge Functions. Jangan salin service-role secret ke frontend.

5. Login sebagai `super_admin` atau `editor`, buka **Karyawan AI**, pilih peran, isi topik, lalu jalankan tugas. Draf akan masuk ke **Manajemen berita** dengan status `review`, bukan `published`.

### Kuota AI

Target awal 2 draf artikel AI/hari. Batas keras maksimal 5 tugas artikel AI per hari (zona waktu Asia/Jakarta). Kuota dicadangkan secara atomik oleh fungsi database `reserve_ai_daily_quota`. Pengaturan target dan batas dapat diubah oleh Super Admin, tetapi batas database tetap maksimum 5.

### Batas kemampuan AI versi ini

Worker menjalankan satu permintaan model berdasarkan topik dan URL awal yang dimasukkan editor. Worker **belum melakukan crawling web, pemantauan RSS terjadwal, pencarian internet mandiri, pengiriman notifikasi, atau verifikasi sumber otomatis**. URL yang diberikan hanya diteruskan sebagai bahan rujukan awal; editor harus membuka dan memeriksa sumbernya sendiri. Tidak ada AI yang boleh menerbitkan berita.

## 5. Media, komentar, kategori, dan sumber

- `ruang-opini-media` adalah bucket publik untuk materi editorial yang sudah disetujui. Dashboard dapat mengunggah JPG, PNG, WebP, MP4, atau PDF sampai 25 MB. URL pada bucket publik dapat diakses siapa pun; jangan unggah berkas rahasia atau kiriman narasumber.
- Tabel komentar memiliki status moderasi, tetapi pengiriman komentar publik sengaja belum diberi policy anon. Aktifkan setelah CAPTCHA server-side dan rate limit tersedia.
- Dashboard dapat mengelola daftar kategori dan menyimpan daftar RSS/sumber. Menu publik membaca daftar aktif dari database dan halaman dinamis menggunakan `halaman.html?slug=...`. Worker RSS terjadwal belum tersedia; pencatatan URL sumber bukan berarti feed dipantau otomatis.

## 6. Hak akses

- `super_admin`: seluruh pengaturan, akun, konfigurasi AI, dan editorial.
- `editor`: mengelola berita, kiriman, halaman, dan tugas AI.
- `reporter`: profil peran untuk pengembangan modul peliputan berikutnya.
- `ad_manager`: pengelolaan iklan.

Pembuatan profil staf tambahan dilakukan lewat Supabase Auth dan penambahan UUID ke `profiles` oleh Super Admin. Tidak ada formulir registrasi publik.

## 7. Tahap yang perlu diselesaikan sebelum peluncuran publik

- Isi kontak redaksi, identitas legal, kebijakan privasi, pedoman media siber, koreksi dan hak jawab.
- Tambahkan CAPTCHA server-side dan rate limiting sebelum membuka komentar publik atau menerima kiriman dalam skala besar.
- Tambahkan workflow unggah foto/video/dokumen ke Supabase Storage; form kiriman versi ini baru menerima teks dan URL sumber.
- Lengkapi UI CRUD kategori, halaman dinamis, pengaturan menu, role granular, dan manajemen pengguna.
- Lengkapi moderasi komentar, monitoring RSS dengan mitigasi SSRF, notifikasi, laporan, audit lanjutan, serta kebijakan retensi.
- Uji seluruh RLS dengan akun anon, editor, ad manager, dan super admin.
- Periksa seluruh berita, foto, dan materi iklan untuk hak cipta, akurasi, dan izin publikasi.

## 8. File panduan

Lihat `DEPLOYMENT-CHECKLIST.md` dan `SECURITY.md` sebelum mengaktifkan website untuk publik.
