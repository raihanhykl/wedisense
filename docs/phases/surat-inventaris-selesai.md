# Surat Pernyataan Inventaris + komponen UI AMS

## Surat (menu Handover Forms)

- Isi PDF mengikuti template perusahaan: logo, tabel hijau, lima pernyataan, dan tiga
  kolom tanda tangan (Yang Menyerahkan, Yang Menerima, Mengetahui).
- Nama file: `Surat Pernyataan Inventaris - [Nama Karyawan].pdf`.
- Nomor surat: `[NNN]/SPI/WNET/[bulan romawi]/[tahun]`, urut per tahun mulai dari 001.
- ID Karyawan terisi otomatis. Jabatan dan nomor telepon karyawan tidak lagi dicetak.
- Tabel memuat **Asset Number**.
- Tanggal surat = tanggal pembuatan (WIB), tidak bisa diisi manual.
- **Additional assets**: barang yang tidak tercatat di AMS (mouse, charger, tas, dan lain-lain).
- Departemen/divisi opsional. Kosong = garis titik-titik di surat. Isian terakhir untuk
  karyawan itu diingat.
- Penanda tangan default diatur di **Settings → Company** dan bisa diganti per surat.
- Surat bisa diedit selama masih draft. Mengunduh atau membuka preview PDF menguncinya.

### Buat banyak surat sekaligus

**Handover Forms → Create in bulk**: pilih karyawan, klik Create. Satu surat per orang,
terisi aset yang mereka pegang. Additional assets untuk semua orang diisi sekali; untuk
satu orang saja, pakai **Adjust** di baris namanya. Maksimal 100 surat, semuanya jadi
atau tidak sama sekali. Hasilnya diunduh sebagai satu PDF untuk dicetak atau ZIP berisi
satu PDF per karyawan.

## Database

Migrasi `20261231043555_handover_letter` hanya menambah kolom dan melonggarkan dua kolom
menjadi boleh kosong. Data lama tetap. Surat lama memakai nomor lamanya, tetapi PDF-nya
tercetak dengan format baru.

## Komponen UI

Komponen form bawaan browser di AMS diganti dengan komponen dari `components/ui`:

- pilihan: `SelectField`; pilihan dengan pencarian: `SearchPicker` / `UserPicker` / `AssetPicker`
- tanggal: `DatePicker`; centang: `Checkbox`; dialog: `Dialog`
- konfirmasi: `confirmDialog()` dan `promptDialog()` dari `confirm-dialog.tsx`,
  pengganti `window.confirm` dan `window.prompt`; pesan gagal/berhasil memakai toast

Halaman baru memakai komponen yang sama, bukan `<select>` atau `<input type="date">`.

Bug lama yang ikut diperbaiki:

- pilihan aset di form movement dan maintenance hanya memuat 20 aset pertama; kini semua bisa dicari
- waktu log maintenance tersimpan bergeser 7 jam; penanggung jawab jadwal tidak bisa dikosongkan
- Esc untuk menutup dialog ikut menghapus pilihan aset di daftar
- tab Print Jobs selalu kosong karena `GET /api/print-jobs` belum ada
- editor label memperingatkan "unsaved changes" padahal template belum diubah
