# SMS — Perbaikan UI: pintu masuk, komponen, showroom aktif, dan filter (selesai)

**Tanggal:** 29 Desember 2026 · **Branch:** `feat/sms-rto-orders` · **PR:** #15 → `staging`, setelah PR #14
Laporan sebelumnya: [sms-rto-orders-selesai.md](sms-rto-orders-selesai.md)

Cakupan: layar SMS, halaman masuk, dan menu samping. Isi halaman AMS belum diubah. **Tidak ada migrasi database.**

---

## 1. Fitur yang selesai

### 1.1 Pintu masuk
- Pojok kiri atas sekarang hanya bertuliskan **Wedisense**.
- Setelah login, user yang punya akses ke dua sistem memilih kartu **SMS** atau **AMS**. User yang hanya punya satu akses langsung masuk ke sistemnya.
- Menu samping hanya menampilkan menu sistem yang sedang dibuka. Pindah lewat **Switch to AMS** / **Switch to SMS** di kiri bawah; tombol ini hanya muncul bagi user dengan dua akses.

### 1.2 Showroom aktif
- Pemilih showroom pindah ke bar atas dan ada di semua menu SMS. Pilihannya berlaku untuk semua menu.
- User yang hanya punya satu showroom melihat namanya saja.

### 1.3 Komponen baru
- Dropdown, kalender, tanggal + jam (WIB), rentang tanggal, checkbox, dan dialog memakai komponen bergaya shadcn, bukan bawaan browser. Dropdown dengan 9 pilihan atau lebih punya kotak pencarian.
- Dialog tidak tertutup karena klik di luar, supaya isian tidak hilang. Tutup dengan Esc, tanda X, atau tombol batal.

### 1.4 Cari, filter, dan urutkan

| Menu | Cari | Filter | Urutkan |
|---|---|---|---|
| Units | VIN, nomor mesin, nopol | Status (tab), model, varian, riwayat RTO | VIN, status, tanggal terima |
| Shipments | Batch, surat jalan | Status (tab), tanggal kirim | Dibuat, tanggal kirim, batch |
| Inspections | VIN | Hasil (tab), alasan, tanggal | Tanggal, VIN |
| Orders (SPK) | SPK, customer, VIN | Status (tab), sales, tanggal | Tanggal, SPK, customer |
| RTO Orders | Customer, VIN, nomor kontrak | Status (tab), sales, tanggal, *Overdue only* | Tanggal ambil / mulai kontrak, customer, nomor kontrak |
| Show units | VIN, event, lokasi | Status (tab), tanggal kirim | Tanggal kirim, rencana kembali, event |
| Returns | Nomor permintaan, VIN | Status (tab), tanggal | Tanggal, nomor permintaan |
| Product Master | Model, varian, warna | Model, aktif/nonaktif | Model, varian |

- Urutkan lewat kotak **Sort** atau klik judul kolom; klik lagi untuk membalik.
- Di HP, filter ada di balik tombol **Filters**.
- Filter tersimpan di alamat halaman, jadi tetap ada setelah *refresh* dan bisa dibagikan sebagai link.
- *Opening Balance* adalah form impor tanpa daftar, jadi hanya komponennya yang berubah.

### 1.5 Perbaikan bug
- **Returns → Closed** sebelumnya ikut menampilkan permintaan milik showroom lain. Sekarang hanya yang melibatkan showroom yang dipilih, dan hanya yang boleh dilihat user.

---

## 2. Cara testing manual (di staging)

| # | Langkah | Hasil yang harus terlihat |
|---|---|---|
| 1 | Login dengan akun yang punya akses SMS dan AMS | Dua kartu: SMS dan AMS |
| 2 | Login dengan akun khusus SMS, lalu akun khusus AMS | Langsung masuk ke sistemnya, tanpa kartu |
| 3 | Klik *Switch to AMS* di kiri bawah | Menu samping berganti ke menu AMS |
| 4 | Dengan akun multi-showroom, buka *Units* dan ganti showroom di bar atas | Daftar unit berganti |
| 5 | Pindah ke *Orders*, *Returns*, dan dashboard | Showroom tetap yang baru dipilih |
| 6 | *Units*: pilih satu model, cari 4 digit akhir VIN, lalu *refresh* | Hasil tersaring dan filternya bertahan |
| 7 | Klik judul kolom *VIN* dua kali | Urutan berbalik |
| 8 | *Orders*: filter satu sales dan *Last 7 days* | Hanya SPK sales itu dalam 7 hari terakhir |
| 9 | *RTO Orders*: centang *Overdue only* | Hanya booking yang lewat tanggal ambil |
| 10 | Buka *Change date*, klik di luar dialog, lalu tekan Esc | Klik di luar tidak menutup; Esc menutup |
| 11 | Simpan booking RTO tanpa mengisi apa pun | Kolom wajib bergaris merah dengan pesannya |
| 12 | *Returns* → *Closed* | Hanya permintaan yang melibatkan showroom aktif |
| 13 | Ulangi langkah 6 dan 10 di HP | Tidak ada bagian yang terpotong atau bertumpuk |

---

## 3. Rencana berikutnya
1. **Tampilan AMS** memakai komponen yang sama (±40 file), sebagai PR terpisah.
2. **Tahap 5 — Pilot**, tidak berubah dari [laporan Tahap 4](sms-tahap-4-selesai.md#3-rencana-tahap-5--pilot).

---

## Lampiran — bukti verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Typecheck, lint, `tour:check`, build web | Lulus, 0 error |
| Unit test API | 821/821 lulus |
| Integration test (PostgreSQL asli) | 110/110 lulus, termasuk 9 test baru untuk filter dan urutan |
| Browser (Chrome headless, database uji terpisah) | 51/51 pemeriksaan lulus: pintu masuk, showroom, filter 8 menu, dialog, dan penyimpanan booking RTO, serah terima, SPK, serta show unit. Tidak ada overflow horizontal di 360 / 768 / 1440 px pada layar yang diuji |

**Belum diuji lewat layar** setelah komponennya diganti: menyimpan hasil inspeksi, mencatat motor kembali dari show, membuat dan memutuskan retur, penerimaan shipment, serta impor manifest dan Opening Balance sampai selesai. API-nya sudah diuji otomatis.

**Library baru** (gratis, lisensi MIT): Radix UI (checkbox, dialog, popover, radio group, select), `cmdk`, dan `react-day-picker`.
