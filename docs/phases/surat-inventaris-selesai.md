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
- Departemen/divisi diisi dengan job position karyawan. Kalau belum ada, surat mencetak
  garis titik-titik.
- Penanda tangan default diatur di **Settings → Company** dan bisa diganti per surat.
- Surat bisa diedit selama masih draft. Preview dan unduh PDF tidak mengubah status.
  Tombol **Issue** yang mengunci isi surat.

### Aset yang boleh masuk surat

Aturan ini diperiksa server saat surat dibuat, diedit, dan di-issue.

| Jenis | Aset yang boleh dipilih |
|---|---|
| Company → Employee | yang belum ada pemegangnya, atau sudah dipegang penerima itu sendiri (surat susulan) |
| Employee → Employee, Employee → Company | hanya yang dipegang karyawan yang menyerahkan |

### Surat otomatis dari edit aset

Mengganti **Assigned To** di halaman edit aset mencatat movement sekaligus membuat draft
surat (jenisnya mengikuti perubahan). Kalau surat untuk serah terima itu sudah dibuat
lebih dulu, surat itu yang dipakai. Nomor suratnya tampil di Recent Movements.

Selama surat masih draft, aset tidak bisa dipindahkan lewat jalur mana pun: edit aset,
aksi massal, maupun modul Movements. Karyawan dan aset yang sudah berpindah di draft
tersebut tidak bisa diubah, dan draft-nya tidak bisa dihapus.

Assign massal dari daftar aset dan modul Movements tidak membuat surat otomatis.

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
