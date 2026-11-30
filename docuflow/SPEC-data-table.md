# DataTable bersama

## Tujuan dan kontrak desain
Semua tabel daftar memakai plugin JavaScript lokal yang sama: dokumen, permintaan, persetujuan, jenis, kategori, otorisasi, template, pengguna, departemen, seksi, dan riwayat putaran. Editor worksheet tetap menggunakan grid khususnya.

Mengikuti UI-DESIGN.md: Plus Jakarta Sans, navy/biru, permukaan putih, garis halus, radius 6/8/12, jarak kelipatan 4. Toolbar kompak, header kolom dapat diurutkan, footer konsisten. Pada ponsel kontrol membungkus, tabel administratif dapat digeser, dokumen tetap memakai tampilan bertumpuk. Tidak menambah dependency runtime.

## Perilaku dan penerimaan
- Pencarian lintas kolom data, urutan teks/numerik/tanggal, pagination 10/25/50/100, jumlah hasil dan navigasi berlabel.
- Filter domain yang sudah ada tetap bekerja sebelum pagination; aksi dan izin dokumen tetap mengikuti sumber aplikasi.
- Pemilih kolom melindungi kolom utama dan aksi, mode ringkas, reset tampilan. Ukuran halaman, kepadatan, kolom dan urutan disimpan per akun/per tabel. Pencarian dan pilihan baris tidak disimpan.
- Pilihan baris lintas halaman dibatasi hasil filter terkini; pilih semua hanya halaman aktif. Ekspor CSV mencakup hasil filter atau pilihan, kolom terlihat, tanpa kolom aksi, dengan pelindung formula spreadsheet. Ekspor hanya metadata yang sudah ditampilkan kepada akun.
- Otorisasi tidak menambah checkbox pilihan baris. Semua checkbox izin tetap terpasang di form selama pencarian/pagination sehingga penyimpanan tidak menghilangkan izin halaman lain.
- Header sort memakai tombol dan aria-sort, status memakai aria-live, kontrol keyboard/fokus jelas, menu kolom tutup dengan Escape/klik luar, empty state menyediakan reset.
- Pembukaan file lokal dan tiga entrypoint tetap tersedia. Storage preferensi rusak/tidak tersedia tidak menghentikan tabel.

## Implementasi dan verifikasi
Core murni `dist/data-table-core.js`, UI `dist/data-table.js`, style `dist/data-table.css`, integrasi eksplisit sesudah render aplikasi. Uji Node di `tests/data-table.test.cjs`; uji browser terisolasi melalui Playwright karena Chrome DevTools MCP tidak tersedia.

Urutan: uji core → core → UI satu tabel → integrasi seluruh daftar → pengujian interaksi, izin, form otorisasi, file lokal dan viewport 320/768/1024/1440.

Perintah: `npm test`, `npm run check`, `python docuflow/tests/browser-data-table.py`. Aplikasi tidak membutuhkan build; `docuflow/dist` merupakan source runtime yang dipelihara repository.
