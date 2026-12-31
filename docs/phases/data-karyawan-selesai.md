# Data karyawan dari HR + Job Position

## Yang berubah

- Kolom baru `users.job_position` (boleh kosong).
- **Users & Employees**: posisi tampil di bawah nama, bisa dicari, bisa diisi di form
  tambah/ubah karyawan dan di "Add employees (bulk)".
- "Paste from spreadsheet": urutan `Name, Employee ID`, lalu posisi, email, dan nomor
  telepon dalam urutan bebas.
- Tab **Resigned**: semua karyawan yang sudah keluar, baik yang dihapus maupun yang
  statusnya diubah ke Resigned, dengan tanda bila masih memegang aset. Mereka tidak lagi
  muncul di tab lain.
- Tombol **History** di setiap karyawan: aset yang dipegang sekarang dan semua perpindahan
  aset dari atau ke orang itu.
- Script `apps/api/scripts/import-employees.ts` untuk memasukkan daftar Excel dari HR.

## Cara impor daftar Excel

Kolom sheet pertama: `Employee ID | Full Name | Job Position`.

```bash
pnpm --filter api employees:import <daftar.xlsx> --map <map.json>           # lihat dulu
pnpm --filter api employees:import <daftar.xlsx> --map <map.json> --apply   # terapkan
```

- Karyawan yang sudah ada **diperbarui di tempat**: nama, Employee ID, posisi. Aset,
  riwayat, email, login, dan role tetap.
- Sisanya ditambahkan sebagai karyawan tanpa login.
- Karyawan yang tidak ada di Excel hanya dilaporkan, tidak diubah.
- Pencocokan: Employee ID, lalu file map, lalu nama yang sama persis.
- Satu transaksi, tercatat di audit log, aman dijalankan ulang.

File map untuk nama yang penulisannya berbeda (`skip` = jangan disentuh dulu):

```json
{ "match": { "<ID sekarang>": "<ID di Excel>" }, "skip": ["<ID di Excel>"] }
```

File Excel dan map berisi data pribadi: **jangan di-commit**.

## Setelah deploy

Backup database, jalankan tanpa `--apply`, periksa daftarnya, baru `--apply`.
Di VPS: `cd apps/api && pnpm exec tsx --env-file=.env scripts/import-employees.ts …`

## Uji manual

1. Users & Employees → cari posisi, misalnya "Sales Admin".
2. Edit satu karyawan → ubah Job position → Save → posisi baru tampil di bawah nama.
3. Add employees (bulk) → tempel baris berisi posisi → Create.
4. Tab Resigned → History pada satu orang → aset dan riwayat perpindahannya tampil.
5. Buka aset milik karyawan yang ID-nya diganti → pemegangnya tetap, namanya sudah baru.
