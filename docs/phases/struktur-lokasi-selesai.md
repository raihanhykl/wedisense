# Struktur lokasi: region, showroom, dan sub-area (selesai)

**Tanggal:** 30 Desember 2026 · **Branch:** `feat/location-structure` → `staging`, setelah PR #16

AMS dan SMS memakai satu tabel lokasi yang sama. Setiap showroom punya kota dan kecamatan, dan bisa punya sub-area.
Migrasi database hanya **menambah** tabel dan kolom; tidak ada data yang dihapus.

---

## 1. Struktur

```mermaid
erDiagram
    Province ||--o{ City : "punya"
    City ||--o{ District : "punya"
    District |o--o{ Location : "letak showroom"
    Location |o--o{ Location : "berisi (parentId)"
    Location ||--o{ Asset : "site atau sub-area"
    Location |o--o{ SmsUnit : "hanya site dengan holdsStock"

    Location {
        uuid id PK
        string name
        string code UK
        enum level "REGION, SITE, AREA"
        string districtCode FK "wajib untuk SITE"
        boolean holdsStock "hanya SITE"
        uuid parentId FK
        boolean isActive
    }
    District {
        string code PK "kode Kemendagri, mis. 32.75.06"
        string name
        string cityCode FK
    }
```

| Level | Contoh | Berada di dalam | Aset | Stok motor |
|---|---|---|---|---|
| `REGION` | Jabodetabek, Greater Bandung | region lain, atau paling atas | tidak | tidak |
| `SITE` | Sudirman, Pondok Indah, pabrik Cikarang | region, atau paling atas | ya | ya, bila `holdsStock` |
| `AREA` | Lantai 2, Service Center | satu site | ya | **tidak pernah** |

Aturan yang dijaga server (`apps/api/src/modules/locations/structure.ts`):

- Site wajib punya kecamatan. Kota dan provinsi disalin dari kecamatan, jadi tidak bisa berbeda.
- Maksimal satu showroom aktif (`holdsStock`) per kecamatan. Kantor atau pabrik tanpa stok tidak dihitung.
- Lokasi yang diarsipkan tidak bisa dipilih untuk aset maupun stok.
- Lokasi tidak bisa diarsipkan selama masih berisi motor atau sub-area aktif. Asetnya harus dipindahkan dulu.
- Aset menyimpan satu `locationId` yang menunjuk ke site **atau** sub-area. Site dari sebuah sub-area selalu terbaca dari induknya, jadi keduanya tidak bisa bertentangan.

Data wilayah: 38 provinsi, 514 kota/kabupaten, 7.285 kecamatan, dari
[cahyadsn/wilayah](https://github.com/cahyadsn/wilayah) (MIT, Kepmendagri 300.2.2-2430/2025), disimpan di `apps/api/prisma/data/regions.tsv`.

---

## 2. Fitur

- **Form lokasi:** pilih Level, lalu kota dan kecamatan dari dropdown berpencarian. Centang *Keeps motorcycle stock* bila tempat itu showroom SMS.
- **Sub-area:** buka sebuah site → tab *Sub-locations* → *Add sub-area*.
- **Pemilih lokasi berbentuk pohon** di semua form: aset, movement, PO, laporan, serah terima, hak akses user. Hanya lokasi aktif yang muncul. Bisa dicari dengan nama, kode, kota, atau kecamatan.
- **Aset:** field *Location* dan *Sub-area (optional)*. Sub-area tampil di daftar, detail, riwayat movement, dan laporan Excel.
- **Filter kota** di daftar aset (ikut ke export dan saved view) dan daftar lokasi.
- **SMS:** pemilih showroom menampilkan kecamatan dan kota, dan bisa dicari dengan keduanya.
- **Impor lokasi:** template baru dengan kolom Level, City, District, Keeps Stock, dan lembar daftar kecamatan. Template lama ditolak dengan pesan yang jelas.

Bug yang ikut diperbaiki:

- Dropdown lokasi di beberapa form hanya memuat 20 lokasi pertama.
- Export aset dengan filter lokasi tidak menyertakan aset di sub-lokasinya.
- Form lokasi tidak menampilkan pesan bila gagal disimpan.

---

## 3. Setelah deploy: rapikan data lokasi

Sekali per environment, **segera setelah deploy**. Sebelum dijalankan, SMS belum punya showroom untuk dipilih.

```bash
cd /var/www/wedisense-staging/apps/api      # production: /var/www/wedisense/apps/api
pnpm exec tsx --env-file=.env scripts/normalize-locations.ts            # lihat dulu
pnpm exec tsx --env-file=.env scripts/normalize-locations.ts --apply    # terapkan
```

Skrip ini memuat data wilayah, mengisi level dan kecamatan lokasi yang ada, serta mengaktifkan lagi 8 sub-area Pondok Indah dan Gadobangkong bila terarsip. Aset, movement, dan role tidak disentuh. Setiap perubahan lokasi tercatat di audit log, dan menjalankannya lagi tidak mengubah apa pun. Untuk production, backup database lebih dulu.

---

## 4. Cara testing manual

| # | Langkah | Hasil yang harus terlihat |
|---|---|---|
| 1 | *Locations* → filter kota *Kota Bandung* | Hanya Paskal, di bawah Greater Bandung |
| 2 | *Add Location*, level Site, tanpa kota → *Save* | Diminta mengisi kota dan kecamatan |
| 3 | Isi Kota Bandung + Cicendo, centang *Keeps motorcycle stock* → *Save* | Ditolak: Cicendo sudah punya showroom Paskal |
| 4 | Ganti kecamatan ke Coblong → *Save* | Tersimpan |
| 5 | Buka lokasi baru itu → *Sub-locations* → *Add sub-area* | Site sudah terisi; sub-area muncul setelah disimpan |
| 6 | Arsipkan sub-area itu, lalu buka form aset | Sub-area itu tidak bisa dipilih |
| 7 | *Assets* → *Edit* → *Location*, ketik `cicendo` | Hanya Paskal yang muncul |
| 8 | Pilih Pondok Indah, lalu *Sub-area* → Head Office Lantai 2 → *Save* | Detail aset menampilkan lokasi dan sub-areanya |
| 9 | *Assets* → filter kota, lalu *Export Excel* | Isi Excel sama dengan daftar yang tersaring |
| 10 | SMS → buka pemilih showroom di bar atas | Kecamatan dan kota tampil; pabrik Cikarang tidak ada di daftar |

---

## 5. Berikutnya

1. Penyeragaman tampilan layar AMS dengan komponen baru.
2. SMS Tahap 5: pilot.
