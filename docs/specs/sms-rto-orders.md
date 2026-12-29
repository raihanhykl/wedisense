# SMS — RTO Orders: booking RTO tanpa SPK

**Status:** disetujui owner dan selesai dikerjakan ([laporan](../phases/sms-rto-orders-selesai.md)) · **Tanggal:** 29 Desember 2026 · **Ukuran:** L (ada perubahan skema)
**Acuan:** [stock-management-system.md](stock-management-system.md) §4.3 · [sms-technical-design.md](sms-technical-design.md)
**Bergantung pada:** PR #14 (Tahap 4). Dikerjakan sebelum Tahap 5.

## 1. Masalah

Di lapangan, RTO memakai **kontrak, bukan SPK**:

1. Customer mendaftar dan disetujui di aplikasi lain, di luar WediSense.
2. Admin menerima order RTO yang sudah disetujui, lalu mem-booking unit untuk customer dan sales terkait. **Nomor kontrak belum ada.**
3. Customer sering baru bisa mengambil motor di kemudian hari. Kontrak dibuat di sistem lain, dicetak, dan ditandatangani pada **hari serah terima**. Saat itulah admin mengetik nomornya di WediSense.

Saat ini booking selalu mewajibkan nomor SPK, sehingga langkah 2 tidak bisa dicatat dengan benar.

## 2. Keputusan owner (29 Desember 2026)

| Topik | Keputusan |
|---|---|
| Pendekatan | Tambah jenis order `SALE` / `RTO` pada tabel order yang ada (opsi A) |
| Pembuatan kontrak | Di sistem lain. WediSense hanya mencatat nomornya |
| Referensi aplikasi pendaftaran | Tidak ada, jadi tidak ada kolomnya |
| RTO langsung tanpa booking | Jarang, tetapi mungkin. Jalurnya dipertahankan di kartu VIN |

## 3. Alur

```mermaid
flowchart LR
    A[Order RTO disetujui di aplikasi lain] --> B[New RTO booking]
    B --> C[Booked: fisik tetap, tidak siap ditawarkan]
    C -->|Ubah tanggal| C
    C -->|Batal + alasan| R[Ready]
    C -->|Hari H: cocokkan VIN + nomor kontrak| D[RTO aktif]
    R -.->|Jarang: langsung dari kartu VIN| D
    D --> E[Retur, tutup kontrak, atau alih milik: tidak berubah dari Tahap 4]
```

## 4. Layar

### 4.1 Menu baru: RTO Orders
Tampil di sidebar bagian *Stock*, di bawah *Orders (SPK)*, untuk pemegang izin `sms-rto:manage`.

| Tab | Isi |
|---|---|
| **Waiting for pickup** | Booking RTO, diurutkan menurut rencana tanggal ambil. Yang lewat tanggal diberi label *Overdue* |
| **Active** | Kontrak berjalan, motor di customer |
| **Awaiting closure** | Motor sudah kembali, kontrak belum ditutup |
| **Closed** | Kontrak selesai beserta hasil akhirnya |

Pencarian: nama customer, VIN, dan nomor kontrak. Tombol utama: **New RTO booking**.

### 4.2 New RTO booking
- Isian wajib: unit *Ready*, customer, sales, dan rencana tanggal ambil.
- Isian opsional: telepon, No. KTP, dan catatan.
- Satu booking berisi satu unit, karena satu kontrak berlaku untuk satu VIN.
- Tidak ada isian SPK maupun nomor kontrak.
- Unit yang keburu di-booking orang lain menampilkan pesan konflik dan alternatif, seperti di form SPK.

### 4.3 Aksi pada booking
- **Hand over**: cocokkan VIN pada rangka (centang wajib), isi nomor kontrak, tanggal mulai, dan jam serah terima. Customer dan sales terisi dari booking.
- **Change date**: ubah rencana tanggal ambil.
- **Cancel**: alasan wajib; unit kembali *Ready*.

### 4.4 Layar yang berubah
- **Kartu VIN, unit *Ready*:** tombol *Book* dipecah menjadi *Book (SPK)* dan *Book for RTO*. *Hand over as RTO* tetap ada untuk kasus tanpa booking.
- **Kartu VIN, unit *Booked*:** *Hand over as RTO* hanya muncul bila booking-nya RTO. Booking tanpa SPK ditampilkan sebagai "RTO booking" beserta nama customer.
- **Orders (SPK):** hanya menampilkan order `SALE`. Tombol *Hand over as RTO* dihapus.
- **Dashboard, *Needs follow-up*:** antrean baru *RTO pickups due*, berisi booking yang rencana ambilnya hari ini atau sudah lewat. Booking RTO tidak ikut aturan pengingat 3 hari.
- **Pesan konflik:** untuk booking RTO, tertulis "Already booked by Dina for an RTO customer".
- **Opening Balance:** keadaan baru *booking rto*, tanpa nomor SPK, dengan kolom rencana tanggal ambil yang opsional. Template dan sheet *Guide* ikut diperbarui.

## 5. Aturan

1. Order `SALE` wajib punya nomor SPK. Order `RTO` tidak boleh punya.
2. *Record sale*, *Confirm pickup*, dan *Add units* ditolak untuk order `RTO`.
3. Serah terima RTO ditolak untuk unit yang di-booking lewat SPK. Kalau customer beralih ke RTO, batalkan booking SPK-nya lalu buat booking RTO.
4. Kontrak baru dibuat **saat serah terima**, bukan saat booking. Booking yang batal tidak meninggalkan kontrak.
5. Nomor kontrak tetap unik di seluruh jaringan, dan satu VIN maksimal punya satu kontrak terbuka.
6. Rencana tanggal ambil: hari ini sampai 1 tahun ke depan (pencegah salah ketik).
7. Izin: `sms-rto:manage` di showroom tempat unit berada. Tidak ada izin baru.
8. No. KTP tetap hanya terlihat oleh pemegang `sms-customers:view`.

## 6. Perubahan teknis

**Satu migrasi, tanpa menghapus atau mengubah isi data:**

| Tabel | Perubahan |
|---|---|
| `sms_orders` | Kolom `kind` (enum `SmsOrderKind`: `SALE`, `RTO`), default `SALE`, sehingga order lama otomatis `SALE` |
| `sms_orders` | `spk_number` menjadi nullable |
| `sms_order_lines` | Kolom `planned_handover_date` (DATE, nullable) |

- Unique `(showroom_id, spk_number)` tetap. PostgreSQL mengizinkan banyak nilai NULL.
- Penguncian unit, idempotensi, ledger, dan audit memakai fungsi yang sudah ada di modul orders.
- Kontrak tetap memakai `sms_rto_contracts` tanpa perubahan skema.
- Tipe `spkNumber` menjadi nullable. Semua pemakaiannya di API dan web harus menangani nilai kosong: orders, units, dashboard, pencarian, dan opening balance.
- Tidak ada dependency baru dan tidak ada perubahan pada `packages/shared/locales`.

**Bug yang diperbaiki sekalian:** serah terima RTO dari booking yang jamnya diisi mundur mencatat jam input di `sms_order_lines.rto_handover_at`, bukan jam serah terima yang diisi (`rto-contracts/service.ts`).

## 7. Acceptance criteria

| ID | Percobaan | Hasil yang harus terlihat |
|---|---|---|
| R01 | Buat booking RTO untuk unit *Ready* tanpa SPK dan nomor kontrak | Tersimpan. Fisik tetap, *Ready* turun 1, *Booked* naik 1. Tidak ada kontrak terbentuk |
| R02 | Dua admin mem-booking VIN yang sama bersamaan, satu lewat SPK dan satu lewat RTO | Tepat satu berhasil; yang lain mendapat pesan konflik dan unit alternatif |
| R03 | Serah terima booking RTO dengan nomor kontrak | Kontrak aktif dengan customer dan sales dari booking. Fisik turun 1. Booking pindah dari *Waiting for pickup* ke *Active* |
| R04 | Serah terima dengan nomor kontrak yang sudah dipakai | Ditolak dengan pesan jelas; unit tetap *Booked* |
| R05 | Batalkan booking RTO | Alasan wajib; unit kembali *Ready*; tidak ada kontrak tersisa |
| R06 | Rencana tanggal ambil tiba atau lewat | Muncul di *RTO pickups due*. Setelah *Change date* ke tanggal mendatang, hilang dari antrean |
| R07 | Panggil *record sale*, *confirm pickup*, atau *add units* pada order RTO lewat API | Ditolak server |
| R08 | Serah terima RTO pada unit yang di-booking lewat SPK | Tombol tidak muncul, dan server menolak |
| R09 | Serah terima langsung dari kartu VIN unit *Ready* | Tetap berfungsi seperti Tahap 4 |
| R10 | Serah terima dengan jam yang diisi mundur | Jam yang sama tampil di booking dan kontrak |
| R11 | Impor saldo awal berkeadaan *booking rto* tanpa SPK, lalu serah terima | Impor berhasil, dan serah terima berjalan normal |
| R12 | Admin showroom lain mencoba membuat, membatalkan, atau menyerahkan booking | Ditolak server |
| R13 | Buka SPK lama setelah migrasi | Data dan alur jual putus tidak berubah |

## 8. Di luar cakupan

- Membuat atau mencetak dokumen kontrak.
- Integrasi dengan aplikasi pendaftaran RTO.
- Mengganti unit pada booking tanpa membatalkannya. Untuk sekarang: batalkan, lalu booking ulang.

## 9. Rencana pengerjaan

1. **Skema dan API:** migrasi, booking RTO, aturan per jenis order, perbaikan bug jam, serta unit dan integration test (R01–R05, R07–R13).
2. **Layar:** menu RTO Orders, form, kartu VIN, dashboard, dan Opening Balance (termasuk R06).
3. **Verifikasi:** typecheck, lint, test, build, dan uji browser di 360/768/1440 px.
4. **Dokumentasi:** perbarui spec produk §4.3, desain teknis, dan tulis laporan selesai beserta langkah uji manual.

Semua masuk dalam satu PR ke `staging`.
