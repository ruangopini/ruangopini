# Checklist Instalasi RUANG OPINI

## A. GitHub Pages
- [ ] Repository publik sudah dibuat.
- [ ] `index.html` berada di root repository.
- [ ] Folder `assets/` dan `supabase/` terunggah lengkap.
- [ ] Settings → Pages diarahkan ke `main` dan `/(root)`.
- [ ] URL Pages berhasil dibuka di desktop dan HP.
- [ ] Halaman 404 tidak rusak dan semua path relatif berfungsi.

## B. Supabase
- [ ] Project Supabase khusus RUANG OPINI dibuat.
- [ ] `supabase/schema.sql` dijalankan tanpa error.
- [ ] Admin dibuat melalui Authentication → Users.
- [ ] UUID admin dimasukkan ke `public.profiles` dengan role `super_admin`.
- [ ] URL dan anon/publishable key diisi pada `assets/js/config.js`.
- [ ] `RO_DEMO_MODE` diubah ke `false` setelah tes.
- [ ] RLS diuji untuk anon, super_admin, editor, reporter, dan ad_manager.

## C. AI
- [ ] Provider model dipilih dan memiliki endpoint kompatibel.
- [ ] Secrets hanya disimpan di Supabase Edge Functions.
- [ ] `ai-worker` berhasil di-deploy.
- [ ] Tes satu tugas AI berhasil menghasilkan artikel status `review`.
- [ ] Tes batas kuota 5/hari dan pergantian hari Asia/Jakarta.
- [ ] Pastikan tidak ada jalur yang menerbitkan draf AI otomatis.

## D. Sebelum peluncuran
- [ ] Kontak resmi dan identitas penerbit dilengkapi.
- [ ] Kebijakan privasi, koreksi, hak jawab, dan pedoman editorial tersedia.
- [ ] CAPTCHA/rate limit formulir publik diaktifkan.
- [ ] Proses penyimpanan dan retensi data ditinjau.
- [ ] Uji keamanan dan pemulihan cadangan dilakukan.
- [ ] Semua artikel dan materi visual telah diperiksa editor.

- [ ] Bucket `ruang-opini-media` terbentuk dan policy Storage berhasil dibuat.
- [ ] Uji unggah media oleh editor dan pastikan anon tidak dapat mengunggah.
- [ ] Pastikan komentar publik tetap tertutup sampai CAPTCHA/rate limit aktif.
