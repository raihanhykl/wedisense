# SMS — RTO Orders: booking RTO tanpa SPK (selesai)

**Tanggal:** 29 Desember 2026 · **Branch:** `feat/sms-rto-orders` · **PR:** → `staging`, setelah PR #14 (Tahap 4)
Acuan: [sms-rto-orders.md](../specs/sms-rto-orders.md) · laporan sebelumnya: [sms-tahap-4-selesai.md](sms-tahap-4-selesai.md)

RTO sekarang dimulai dari **booking tanpa SPK dan tanpa nomor kontrak**. Nomor kontrak diketik pada hari serah terima, sesuai alur di lapangan.

**Satu migrasi yang hanya menambah** (`add_sms_rto_orders`): jenis order `SALE`/`RTO`, nomor SPK boleh kosong untuk RTO, dan rencana tanggal ambil. Order lama otomatis menjadi `SALE`. Tidak ada data yang dihapus, dan tidak ada dependency baru.

---

## 1. Fitur yang selesai

### 1.1 Booking RTO — menu **RTO Orders** → **New RTO booking**
- **Apa:** mengunci satu motor *Ready* untuk customer RTO yang sudah disetujui di aplikasi pendaftaran.
- **Cara pakai:** pilih unit, customer, sales, dan rencana tanggal ambil (hari ini sampai 1 tahun ke depan). Telepon, No. KTP, dan catatan opsional. Bisa juga dari kartu VIN → **Book for RTO**; unitnya langsung terisi.
- Kalau unit keburu di-booking orang lain, form menampilkan siapa pemegangnya dan unit penggantinya.

### 1.2 Daftar RTO — menu **RTO Orders**

| Tab | Isi |
|---|---|
| **Waiting for pickup** | Booking yang belum diambil. Yang lewat tanggal berlabel *Overdue* |
| **Active** | Motor di customer, kontrak berjalan |
| **Awaiting closure** | Motor sudah kembali, kontrak belum ditutup |
| **Closed** | Kontrak selesai beserta hasilnya |

Pencarian memakai nama customer atau VIN, dan nomor kontrak pada tiga tab kontrak.

### 1.3 Aksi pada booking
- **Hand over:** centang bahwa VIN pada rangka cocok, lalu ketik nomor kontrak. Customer dan sales sudah terisi dari booking.
- **Change date:** ubah rencana tanggal ambil.
- **Cancel:** alasan wajib. Unit kembali *Ready*, dan tidak ada kontrak yang tertinggal.

### 1.4 Layar lain yang berubah
- **Kartu VIN:** *Book* menjadi **Book (SPK)** dan **Book for RTO**. *Hand over as RTO* tetap ada pada unit *Ready* untuk kasus tanpa booking.
- **Halaman SPK:** tombol *Hand over as RTO* dihapus. Kalau customer beralih ke RTO, batalkan booking SPK-nya, lalu buat booking RTO.
- **Dashboard:** antrean baru **RTO pickups due**, berisi booking yang tanggal ambilnya hari ini atau sudah lewat.
- **Opening Balance:** keadaan baru `booking rto` tanpa SPK, dengan kolom opsional *Rencana Ambil*. Unduh ulang template sebelum mengisi.

### 1.5 Perbaikan bug
- Jam serah terima RTO yang diisi mundur sekarang tercatat sama di booking dan kontrak.
- Form SPK: mengubah teks VIN setelah memilih unit sekarang membatalkan pilihan itu. Sebelumnya unit lama bisa ikut tersimpan.

---

## 2. Cara testing manual (di staging)

**Persiapan:** PR #14 dan PR ini sudah di-merge dan ter-deploy. Pakai akun `SMS_SHOWROOM_ADMIN` di showroom yang punya minimal 4 unit *Ready*. Migrasi berjalan otomatis.

| # | Langkah | Hasil yang harus terlihat |
|---|---|---|
| 1 | *RTO Orders* → *New RTO booking* → unit A, customer, sales, tanggal ambil **hari ini** | Muncul di *Waiting for pickup*. Dashboard: Physical tetap, Ready turun 1, Booked naik 1 |
| 2 | Buka dashboard | Unit A ada di *RTO pickups due* bertanda "Today" |
| 3 | *Change date* ke minggu depan, lalu buka dashboard | Unit A hilang dari antrean |
| 4 | Buka kartu VIN unit A | Tertulis *RTO booking* dan nama customer, tanpa nomor SPK |
| 5 | *Hand over* tanpa mencentang kecocokan VIN | Tombol simpan tidak aktif |
| 6 | Centang, isi nomor kontrak yang **sudah dipakai** | Ditolak "already in use"; unit tetap *Booked* |
| 7 | Isi nomor kontrak baru | Pindah ke tab *Active*. Physical turun 1 |
| 8 | Booking RTO unit B, lalu *Cancel* dengan alasan | Unit B kembali *Ready* |
| 9 | Booking unit C lewat SPK, buka halaman SPK dan kartu VIN-nya | Tidak ada tombol *Hand over as RTO* |
| 10 | Buka form booking RTO untuk unit D. Di browser lain, booking unit D lewat SPK. Simpan form pertama | Pesan "Already booked by …" dan pilihan unit lain |
| 11 | Kartu VIN unit *Ready* → *Hand over as RTO* langsung | Kontrak aktif tanpa booking |
| 12 | *Opening Balance*: unduh template, isi satu baris `booking rto` tanpa SPK, lalu impor | Pratinjau "Booked for RTO"; setelah impor muncul di *Waiting for pickup* dan bisa di-*Hand over* |
| 13 | Buka SPK lama | Data dan alur jual putus tidak berubah |

---

## 3. Rencana berikutnya: Tahap 5 — Pilot

Tidak berubah dari [laporan Tahap 4](sms-tahap-4-selesai.md#3-rencana-tahap-5--pilot): rekap dan ekspor mutasi, koreksi transaksi, pengerasan akses (termasuk pengunci riwayat VIN yang perlu persetujuan), dan uji penerimaan A01–A15.

---

## Lampiran — bukti verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Typecheck API dan web | Bersih |
| Lint API dan web | 0 error (21 warning lama di API) |
| Unit test API | 816/816 lulus |
| Integration test (PostgreSQL asli) | 101/101 lulus, termasuk R01–R05 dan R07–R13 |
| `tour:check` dan build web | Lulus |
| Browser (Chrome headless, database uji terpisah) | 21/21 pemeriksaan lulus: R01–R06, R08, dan R09 lewat layar. Tidak ada overflow horizontal di 360 / 768 / 1440 px pada layar yang diuji |

**Belum diuji lewat layar:** impor *Opening Balance* dengan keadaan `booking rto` (langkah 12). API-nya sudah diuji otomatis (R11).
