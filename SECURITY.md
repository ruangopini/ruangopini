# Catatan Keamanan RUANG OPINI

1. Jangan commit password, API key, token, private key, atau Supabase `service_role` key.
2. Frontend hanya boleh menggunakan anon/publishable key. RLS harus aktif pada semua tabel publik.
3. Admin dibuat secara privat melalui Supabase Auth; jangan aktifkan pendaftaran publik.
4. Jangan memberikan akses `super_admin` kepada akun yang tidak diperlukan.
5. Tugas AI hanya membuat draf status `review`. Editor manusia memeriksa fakta, sumber, keberimbangan, risiko hukum, dan hak jawab sebelum menyetujui lalu menerbitkan.
6. URL sumber yang diberikan ke worker tidak otomatis dibuka atau diverifikasi. Jangan menulis bahwa sumber telah diperiksa jika belum dilakukan.
7. Form kiriman publik memiliki validasi dasar database. Sebelum promosi publik, tambahkan CAPTCHA server-side, rate limiting, pemindaian file saat upload, dan prosedur respons insiden.
8. RLS harus diuji dengan sesi anon dan masing-masing peran. Jangan mengandalkan penyembunyian tombol di browser sebagai kontrol akses.
9. Backup database dan prosedur restore harus disiapkan sebelum digunakan sebagai sistem redaksi aktif.
10. Setiap klaim, data, foto, identitas anak, dan tuduhan harus melalui verifikasi dan pemeriksaan etika oleh editor.
