# AIBCC Global
**AI for a Better Future** — pusat kendali operasional bisnis berbantuan AI.

Website: https://gmas50689-web.github.io/aibcc-global-website/

## Gambaran sistem
AIBCC Global saat ini terdiri dari:
- Website publik dan Owner Command Center dalam `index.html`.
- Autentikasi Owner melalui Supabase Auth dan pemeriksaan peran pada tabel `user_roles`.
- AI Task Center untuk membuat dan memproses tugas agen.
- Approval Desk: keluaran AI berstatus tinjauan perlu diperiksa dan disetujui Owner.
- AI Business Launch Workflow yang menjalankan enam tahap secara berurutan: riset pasar, rancangan produk, konten/kampanye, SEO, penjualan, dan evaluasi CEO.
- Business Operations Center yang menyimpan data produk, kampanye, transaksi keuangan, dan pesanan melalui Supabase.
- Pemeriksaan kesehatan sistem read-only untuk menguji akses baca ke enam tabel utama dengan sesi Owner aktif.
- Ringkasan saldo keuangan pada kartu dashboard dihitung dari transaksi Owner yang berhasil dimuat.
- Retry otomatis terbatas hingga tiga percobaan untuk gangguan AI sementara (misalnya high demand, rate limit, dan gangguan layanan 5xx) pada tugas tunggal maupun workflow enam agen.
- Ekspor cadangan JSON dari data yang didukung. Fitur ini adalah **ekspor**, bukan pemulihan/restore.

## Arsitektur dan layanan
- Frontend: HTML, CSS, dan JavaScript pada `index.html`.
- Hosting: GitHub Pages.
- Database dan autentikasi: Supabase.
- Pemrosesan AI: Supabase Edge Function aktif bernama `super-endpoint`.
- Model AI yang terakhir dikonfigurasi: `gemini-3.5-flash-lite` melalui Gemini API.

Konfigurasi proyek Supabase yang dipakai aplikasi:
- Project ref: `uaihktmdgvythgraxeir`
- URL: `https://uaihktmdgvythgraxeir.supabase.co`

Jangan pernah memasukkan Gemini API key, Supabase service-role key, password, atau token rahasia ke dalam frontend, file yang dipublikasikan, maupun commit Git. Kunci publik Supabase hanya boleh digunakan bersama kebijakan Row Level Security (RLS) yang benar.

## Agen dan alur persetujuan
Workflow peluncuran bisnis menggunakan urutan:
1. `researcher` — riset pasar dan validasi peluang.
2. `product` — rancangan produk dan penawaran.
3. `content` — materi konten dan kampanye pemasaran.
4. `seo` — optimasi SEO dan distribusi digital.
5. `sales` — strategi penjualan dan tindak lanjut pelanggan.
6. `ceo` — evaluasi akhir dan prioritas eksekusi.

Hasil workflow disimpan untuk ditinjau Owner. AI tidak boleh dianggap sebagai pemberi persetujuan final untuk keputusan bisnis, pengeluaran, perubahan akun, atau tindakan yang berdampak pada pelanggan.

Status tugas yang digunakan aplikasi:
- `pending`: menunggu.
- `in_progress`: sedang diproses.
- `review`: hasil tersedia dan menunggu tinjauan Owner.
- `approved`: disetujui Owner.
- `rejected`: ditolak / perlu dicoba kembali.

## Tabel database yang digunakan frontend
Kode frontend saat ini merujuk tabel:
- `user_roles` — pemeriksaan hak akses Owner.
- `ai_agents` — daftar agen AI.
- `ai_tasks` — antrean dan hasil tugas AI.
- `business_products` — data produk.
- `marketing_campaigns` — kampanye pemasaran.
- `finance_transactions` — catatan transaksi keuangan.
- `sales_orders` — pencatatan pesanan penjualan manual.\n- `store_orders` — pesanan katalog publik dan status pembayaran Midtrans.\n- `payout_destinations` — tujuan pencairan DANA atau rekening bank milik Owner.\n- `withdrawal_requests` — permintaan penarikan dana dan status pemrosesannya.\n- `digital_delivery_attempts` — penghitung percobaan cek unduhan dengan hash IP untuk pembatasan laju.

Pastikan tabel, kolom, indeks, dan kebijakan RLS di proyek Supabase sesuai dengan query aplikasi. Daftar ini adalah referensi dari kode frontend, bukan bukti bahwa semua tabel dan kebijakan telah diverifikasi langsung di database.

## Fungsi Supabase aktif
Fungsi aktif yang digunakan aplikasi:
- `super-endpoint` v8 — memproses tugas AI Owner dan menyimpan hasil untuk ditinjau.
- `product-factory` v2 — membuat paket produk digital melalui AI, menyusun dokumen Word dan lembar kerja Excel, mengemasnya menjadi ZIP, lalu menyimpan file secara privat dan membuat produk berstatus `draft`. Fungsi memerlukan sesi JWT dan memverifikasi role Owner.
- `digital-delivery` v2 — memeriksa pembayaran lunas dan membuat tautan unduhan privat sementara.
- `midtrans-gateway` v8 — menangani checkout dan notifikasi pembayaran Midtrans.

Dashboard fungsi:
- https://supabase.com/dashboard/project/uaihktmdgvythgraxeir/functions/super-endpoint
- https://supabase.com/dashboard/project/uaihktmdgvythgraxeir/functions/product-factory
- https://supabase.com/dashboard/project/uaihktmdgvythgraxeir/functions/digital-delivery
- https://supabase.com/dashboard/project/uaihktmdgvythgraxeir/functions/midtrans-gateway

**Penting:** folder `supabase/functions/ai-agent` yang ada di repositori merupakan kode lama dan bukan sumber fungsi aktif `super-endpoint`. Jangan deploy folder lama tersebut sebagai pengganti fungsi aktif. Sumber `product-factory` yang aktif disimpan pada `supabase/functions/product-factory/index.ts`.

### Batas Product Factory AI
- Hasil otomatis selalu dibuat sebagai draf; AI tidak menerbitkan produk ke katalog secara otomatis.
- Paket awal berisi dokumen Word, lembar kerja Excel, dan petunjuk dalam ZIP. Materi tetap wajib ditinjau Owner sebelum dijual.
- Untuk produk game pembelajaran, generator awal menyusun panduan dan bahan aktivitas; belum membuat aplikasi/game interaktif yang dapat dieksekusi.
- Produksi harus diuji dari dashboard Owner untuk memastikan model AI, pembuatan berkas, unggah Storage, dan penyimpanan produk berhasil.

Secrets yang dibutuhkan fungsi, sesuai konfigurasi terakhir:
- `GEMINI_API_KEY` — API key Gemini, disimpan sebagai Supabase Function Secret.
- Variabel Supabase yang digunakan fungsi harus cocok dengan implementasi aktifnya.

Jangan menaruh nilai secret di dokumentasi atau commit.

## Prosedur rilis frontend
1. Periksa perubahan pada branch `main`.
2. Pastikan file HTML/JavaScript lolos pemeriksaan sintaks.
3. Commit perubahan ke GitHub.
4. Tunggu GitHub Pages menerbitkan versi terbaru.
5. Buka website dan lakukan hard refresh: `Ctrl + Shift + R`.
6. Login sebagai Owner dan uji fungsi yang berubah.

## Checklist uji penerimaan
- [ ] Website publik dapat dibuka.
- [ ] Owner dapat login dan logout.
- [ ] Akun non-Owner tidak dapat membuka data Owner.
- [ ] Task baru tersimpan dan dapat dijalankan.
- [ ] Hasil AI tersimpan dengan status `review`.
- [ ] Owner dapat menyetujui atau menolak hasil.
- [ ] Workflow enam agen berjalan berurutan dan setiap hasil tersimpan.
- [ ] Produk, kampanye, transaksi, dan pesanan dapat dibaca/tulis sesuai hak akses.
- [ ] Pemeriksaan kesehatan sistem menunjukkan tabel yang diharapkan dapat dibaca.
- [ ] Ekspor backup JSON berhasil dan file dapat dibuka.
- [ ] Pengguna tidak dapat membaca atau mengubah data milik Owner lain.

Checklist ini harus diisi berdasarkan pengujian nyata. Jangan menandai lulus hanya karena tombol atau tampilan terlihat.

## Backup dan pemulihan
Tombol backup pada Business Operations Center mengekspor data terpilih ke file JSON di perangkat pengguna. Ekspor bukan pengganti backup database terjadwal dari Supabase dan belum menyediakan proses restore. Simpan file backup di lokasi aman, batasi aksesnya, dan jangan membagikan file yang berisi data pelanggan atau keuangan.

Sebelum membangun fitur restore, wajib dibuat validasi skema, pratinjau perubahan, penanganan duplikasi, serta konfirmasi Owner. Restore tidak boleh menghapus atau menimpa data secara diam-diam.

## Batas kemampuan dan tanggung jawab
- AI membantu analisis dan penyusunan rekomendasi; keputusan final tetap pada Owner.
- Uji sintaks statis tidak membuktikan koneksi database, kebijakan RLS, kuota API, atau alur produksi berhasil.
- Perubahan pada Supabase Function, Secrets, Auth, dan kebijakan database harus diverifikasi di Supabase Dashboard.
- Jangan menyimpan data sensitif yang tidak diperlukan.
- Untuk insiden keamanan, cabut/rotasi secret yang terdampak dan periksa log akses sebelum melanjutkan operasi.

---
Dokumen ini mencatat arsitektur dan status implementasi berdasarkan kode repositori serta konfigurasi yang telah dikonfirmasi. Perbarui dokumen setiap kali arsitektur atau nama tabel/fungsi berubah.


## Penjualan online dan pembayaran

- Katalog publik menampilkan produk aktif dari `business_products`.
- Checkout membuat pesanan pada `store_orders` dan meminta sesi pembayaran Midtrans Snap.
- Edge Function aktif `midtrans-gateway` menangani checkout dan notifikasi pembayaran.
- Sumber fungsi aktif disimpan di `supabase/functions/midtrans-gateway/index.ts`. File ini harus menjadi sumber kontrol versi; jangan mengganti fungsi aktif dengan kode lama.
- Endpoint notifikasi Midtrans Sandbox:
  `https://uaihktmdgvythgraxeir.supabase.co/functions/v1/midtrans-gateway/notification`
- Fungsi saat ini masih memakai endpoint Midtrans Sandbox. Pembayaran nyata belum boleh diaktifkan sebelum akun Midtrans disetujui untuk Production, kredensial Production dipasang sebagai Supabase Secrets, endpoint Production dipilih, dan uji transaksi riil dilakukan secara terkendali.
- Notifikasi pembayaran memvalidasi signature dan nominal pesanan. Pemasukan dicatat berdasarkan ID pesanan dengan perlindungan duplikasi.
- Pesanan gagal tidak boleh dicatat sebagai pemasukan. Data Sandbox adalah data pengujian, bukan pendapatan riil.

## Dompet dan penarikan Owner

- Owner dapat menyimpan tujuan DANA atau rekening bank dan mengajukan permintaan penarikan.
- Status penarikan diproses melalui alur Owner: pending → approved → processing → paid, atau rejected sesuai aturan transisi.
- Ketika status menjadi paid, sistem mencatat pengeluaran pada buku keuangan.
- **Transfer uang ke DANA atau bank masih manual oleh Owner.** Status paid pada aplikasi berarti pencatatan telah diselesaikan; status itu tidak membuktikan transfer bank otomatis.
- Jangan menganggap saldo dari transaksi Sandbox sebagai dana yang dapat dicairkan.

## Status operasional pembayaran (pembaruan 13 Desember 2026)

- Edge Function `midtrans-gateway` aktif pada versi 8 dengan verifikasi JWT dimatikan agar webhook Midtrans dapat masuk; notifikasi diverifikasi melalui signature.
- Edge Function `super-endpoint` aktif pada versi 8 dan mewajibkan JWT.
- Audit database terakhir menemukan dua pesanan paid yang masing-masing memiliki satu pemasukan, dua pesanan failed tanpa pemasukan, dan tidak menemukan duplikasi pemasukan.
- Hasil tersebut adalah verifikasi teknis Sandbox, bukan persetujuan Midtrans Production atau bukti pendapatan nyata.


## Digital product delivery (pembaruan 13 Desember 2026)

- Product Factory sekarang menyimpan nama, deskripsi, harga, status, dan berkas produk digital.
- Berkas disimpan dalam bucket privat Supabase Storage `aibcc-digital-products` (maksimum 20 MB; PDF, DOCX, PPTX, XLSX, ZIP). Bucket tidak publik.
- Kebijakan Storage membatasi operasi berkas ke akun Owner.
- Produk hanya dapat diterbitkan ke katalog publik jika berkas produk tersedia.
- Checkout Midtrans menyertakan callback finish menuju halaman pemeriksaan pesanan AIBCC Global.
- Pembeli memasukkan nomor pesanan dan email checkout pada panel Cek Pesanan & Unduh.
- Edge Function `digital-delivery` memeriksa kecocokan email, status pesanan `paid`, kepemilikan produk, dan keberadaan path berkas sebelum membuat signed URL unduhan 10 menit.\n- Endpoint membatasi hingga 10 percobaan per hash IP per 10 menit; IP mentah tidak disimpan.
- Endpoint unduhan tidak menerima status pembayaran dari browser; status diverifikasi langsung dari database server.
- Jangan menyimpan berkas rahasia atau data pribadi yang tidak diperlukan dalam produk unduhan.
- Alur unggah, pembayaran, callback, dan unduhan masih membutuhkan uji end-to-end menggunakan produk sungguhan sebelum peluncuran publik.

## Status implementasi terbaru (13 Desember 2026)

- `super-endpoint`: versi 8, JWT wajib.
- `midtrans-gateway`: versi 8, JWT nonaktif untuk menerima webhook; signature Midtrans diverifikasi.
- `digital-delivery`: versi 2, JWT nonaktif untuk pembeli tanpa akun; endpoint memvalidasi order ID, email, dan status paid sebelum membuat tautan unduhan privat, serta membatasi 10 percobaan per alamat IP yang di-hash dalam 10 menit.
- Fitur AI Market Intelligence tersedia pada Owner dashboard; riset awal berbasis pengetahuan model dan tidak boleh diklaim sebagai pencarian web real-time.
- Produk uji coba `tes produk aibcc` telah diubah menjadi draf agar tidak tampil pada katalog publik.
- Pemeriksaan Supabase terakhir tidak menemukan temuan kritis; masih ada peringatan leaked-password protection dan fungsi SECURITY DEFINER yang harus dievaluasi.
- Midtrans masih Sandbox. Produksi, KYC/approval merchant, unggah produk final, dan pengujian pembeli end-to-end masih menjadi syarat sebelum peluncuran transaksi nyata.


## Uji penerimaan digital delivery

Sebelum produk dijual:
1. Login sebagai Owner.
2. Buat produk dengan deskripsi, harga Rupiah bulat, dan file final.
3. Terbitkan produk hanya setelah isi file, hak distribusi, harga, dan deskripsi diperiksa.
4. Buka katalog dari jendela privat/perangkat lain dan pastikan produk tampil tanpa membocorkan path berkas privat.
5. Lakukan pembelian Sandbox menggunakan data uji Midtrans.
6. Pastikan webhook mengubah status pesanan menjadi `paid` dan hanya satu transaksi pemasukan tercatat.
7. Kembali ke URL finish, isi email yang sama, dan periksa tautan unduhan.
8. Pastikan unduhan berhasil, signed URL kedaluwarsa sekitar 10 menit, dan order pending/failed tidak memperoleh tautan.
9. Uji email yang salah, order ID yang salah, dan pesanan belum lunas; semua harus ditolak.
10. Jangan pindah ke Production sebelum KYC/approval merchant, kredensial Production, dan uji akhir disetujui Owner.
