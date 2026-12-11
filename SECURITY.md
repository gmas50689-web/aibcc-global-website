# AIBCC Global — Security Notes

Dokumen ini adalah daftar kontrol keamanan yang harus dipenuhi sebelum AIBCC digunakan dengan data pelanggan atau transaksi nyata.

## Prinsip utama

1. **Supabase Row Level Security (RLS) adalah pengaman data yang sebenarnya.** Pemeriksaan `user_roles.role === "owner"` di browser hanya mengatur tampilan dan alur login; kode browser dapat dimodifikasi oleh pengguna.
2. Setiap tabel berisi data milik Owner harus membatasi operasi SELECT, INSERT, UPDATE, dan DELETE berdasarkan identitas pengguna yang sedang login.
3. Kebijakan harus memeriksa `auth.uid()` di sisi database. Jangan percaya nilai `owner_id` yang dikirim browser tanpa pemeriksaan database.
4. Tabel referensi bersama seperti `ai_agents` perlu kebijakan terpisah yang hanya mengizinkan pembacaan yang memang diperlukan.
5. Gemini API key dan Supabase service-role key hanya boleh berada di secret server-side. Jangan pernah mengirimkannya ke browser.
6. Jangan menampilkan hasil query atau pesan error yang mengandung token, secret, atau data pribadi kepada pengguna umum.

## Pemetaan tabel yang perlu ditinjau

| Tabel | Jenis data | Kontrol minimum |
|---|---|---|
| `user_roles` | Peran akun | Owner hanya dapat membaca peran akun yang diperlukan; perubahan role dibatasi administrator tepercaya. |
| `ai_agents` | Referensi agen bersama | Pembacaan terbatas sesuai kebutuhan aplikasi; perubahan hanya administrator. |
| `ai_tasks` | Instruksi dan hasil AI | Semua akses data dibatasi ke `owner_id`; proses server juga memverifikasi pemilik tugas. |
| `business_products` | Produk Owner | Semua akses dibatasi ke `owner_id`. |
| `marketing_campaigns` | Kampanye Owner | Semua akses dibatasi ke `owner_id`. |
| `finance_transactions` | Data keuangan | Semua akses dibatasi ke `owner_id`; akses paling ketat. |
| `sales_orders` | Pesanan pelanggan | Semua akses dibatasi ke `owner_id`; minimalkan data pribadi pelanggan. |

Nama tabel di atas mengikuti referensi kode frontend. Verifikasi struktur kolom aktual sebelum membuat atau mengubah kebijakan.

## Pemeriksaan wajib di Supabase

- [ ] RLS aktif pada seluruh tabel yang dapat diakses melalui kunci publishable.
- [ ] Tidak ada kebijakan `USING (true)` atau `WITH CHECK (true)` yang membuka data Owner tanpa alasan.
- [ ] INSERT memastikan `owner_id = auth.uid()`.
- [ ] SELECT, UPDATE, dan DELETE memastikan pemilik baris sama dengan `auth.uid()`.
- [ ] UPDATE membatasi baris lama dan nilai baris baru, bukan hanya salah satunya.
- [ ] Role Owner tidak dapat diberikan sendiri oleh pengguna biasa.
- [ ] Fungsi `super-endpoint` memverifikasi sesi dan kepemilikan task sebelum memprosesnya.
- [ ] Fungsi tidak menerima `owner_id` dari klien sebagai bukti otorisasi.
- [ ] Secret hanya disimpan pada Edge Function Secrets.
- [ ] Log tidak mencatat password, API key, token, atau isi data sensitif secara berlebihan.

## Uji isolasi antar akun

Lakukan hanya menggunakan dua akun uji yang dikendalikan Owner:

1. Akun A membuat satu produk, satu kampanye, satu transaksi, satu pesanan, dan satu tugas AI.
2. Akun B login pada sesi terpisah.
3. Pastikan B tidak dapat membaca, mengubah, atau menghapus data milik A melalui aplikasi maupun permintaan database langsung.
4. Pastikan B tidak dapat membuat baris dengan `owner_id` milik A.
5. Pastikan akun non-Owner ditolak dari dashboard.
6. Ulangi pengujian setelah perubahan kebijakan RLS.

Jangan gunakan data pelanggan nyata untuk pengujian ini.

## Penanganan insiden

Jika secret terungkap:
1. Rotasi/revoke secret yang terdampak segera di penyedia terkait.
2. Perbarui Supabase Function Secrets.
3. Deploy ulang fungsi yang menggunakan secret tersebut.
4. Periksa log penggunaan dan aktivitas mencurigakan.
5. Jangan menghapus log bukti sebelum investigasi selesai.

## Batas audit saat ini

Pemeriksaan kode frontend tidak dapat membuktikan kebijakan RLS atau keamanan Edge Function. Audit final membutuhkan pemeriksaan langsung pada Supabase Dashboard dan uji dua akun. Sampai pengujian itu lulus, jangan menyatakan isolasi data antar Owner telah terverifikasi.
