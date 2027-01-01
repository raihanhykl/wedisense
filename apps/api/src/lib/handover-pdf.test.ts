import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PDFParse } from 'pdf-parse';
import { describe, expect, it } from 'vitest';
import { handoverPdfFileName, renderHandoverLetters, type HandoverPdfData } from './handover-pdf.js';
import { createZip } from './zip.js';

const LAPTOP = {
  itemType: 'Notebook',
  specification: 'Lenovo IdeaPad Slim 3 14IRH10 (i5-13420H, 8 GB)',
  assetNumber: 'WDS-IT/NB-2026-00006',
  serialNumber: 'PF5ABCDE',
  condition: 'GOOD',
  itemNotes: 'Unit + Charger + Tas',
};

function letter(overrides: Partial<HandoverPdfData> = {}): HandoverPdfData {
  return {
    formNumber: '001/SPI/WNET/XII/2026',
    handoverType: 'COMPANY_TO_EMPLOYEE',
    letterDate: new Date(Date.UTC(2026, 11, 22)),
    companyName: 'PT Wedison New Energy Technology',
    logoPath: null,
    employee: { name: 'Budi Santoso', employeeId: '2503099', department: 'Marketing' },
    previousHolder: null,
    companySignatory: { name: 'Gufran Baihaqi', jobPosition: 'HR Executive' },
    acknowledgedBy: { name: 'Muhammad Raihan Haykal', jobPosition: 'Staff' },
    items: [LAPTOP],
    ...overrides,
  };
}

async function read(pdf: Buffer): Promise<{ pages: number; text: string }> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    const result = await parser.getText();
    return { pages: result.total, text: result.text.replace(/\s+/g, ' ') };
  } finally {
    await parser.destroy();
  }
}

describe('renderHandoverLetters()', () => {
  it('prints the letter as the company template has it', async () => {
    const { pages, text } = await read(await renderHandoverLetters([letter()]));
    expect(pages).toBe(1);
    for (const expected of [
      'SURAT PERNYATAAN & SERAH TERIMA INVENTARIS PERUSAHAAN',
      'Nomor: 001/SPI/WNET/XII/2026',
      'ID Karyawan',
      '2503099',
      'Asset Number',
      'Baik / Normal Unit + Charger + Tas',
      'Jakarta, 22 Desember 2026',
      'Yang Menyerahkan,',
      '( Gufran Baihaqi )',
      'Yang Menerima,',
      '( Budi Santoso )',
      'Mengetahui,',
      '( Muhammad Raihan Haykal )',
      '(Materai Rp10.000)',
    ]) {
      expect(text).toContain(expected);
    }
    for (const removed of ['NIK', 'Jabatan', 'Nomor Telepon', 'Petugas IT', '**', '{company}']) {
      expect(text).not.toContain(removed);
    }
  });

  it('has its own wording for a return, signed the other way around', async () => {
    const { text } = await read(
      await renderHandoverLetters([letter({ handoverType: 'EMPLOYEE_TO_COMPANY' })]),
    );
    expect(text).toContain('SURAT PERNYATAAN PENGEMBALIAN INVENTARIS PERUSAHAAN');
    expect(text).toContain('telah mengembalikan inventaris');
    expect(text).not.toContain('telah menerima fasilitas');
    expect(text).not.toContain('Materai');
  });

  it('names the previous holder when one employee hands over to another', async () => {
    const { text } = await read(
      await renderHandoverLetters([
        letter({ handoverType: 'EMPLOYEE_TO_EMPLOYEE', previousHolder: 'Siti Aminah (ID 0101)' }),
      ]),
    );
    expect(text).toContain('yang sebelumnya digunakan oleh Siti Aminah (ID 0101)');
  });

  it('continues a long list on numbered pages without losing a row', async () => {
    const items = Array.from({ length: 150 }, (_, i) => ({
      ...LAPTOP,
      assetNumber: `NB-${String(i + 1).padStart(5, '0')}`,
    }));
    const { pages, text } = await read(await renderHandoverLetters([letter({ items })]));
    expect(pages).toBeGreaterThan(3);
    for (const { assetNumber } of items) expect(text).toContain(assetNumber);
    expect(text).toContain(`Halaman ${pages} dari ${pages}`);
  });

  it('copes with missing and very long values', async () => {
    const { text } = await read(
      await renderHandoverLetters([
        letter({
          acknowledgedBy: null,
          logoPath: '/does/not/exist.png',
          employee: { name: 'Nama '.repeat(40).trim(), employeeId: '1', department: null },
          items: [
            {
              itemType: 'Mouse',
              specification: null,
              assetNumber: null,
              serialNumber: 'X'.repeat(100),
              condition: 'GOOD',
              itemNotes: 'catatan '.repeat(60),
            },
          ],
        }),
      ]),
    );
    expect(text).toContain('Mouse');
    expect(text).toContain('Mengetahui,');
  });

  it('puts several letters in one file, each on its own page', async () => {
    const { pages, text } = await read(
      await renderHandoverLetters([
        letter(),
        letter({ formNumber: '002/SPI/WNET/XII/2026' }),
        letter({ formNumber: '003/SPI/WNET/XII/2026' }),
      ]),
    );
    expect(pages).toBe(3);
    expect(text).toContain('Nomor: 003/SPI/WNET/XII/2026');
  });
});

describe('handoverPdfFileName()', () => {
  it.each([
    ['Budi Santoso', 'Surat Pernyataan Inventaris - Budi Santoso.pdf'],
    ["Nur 'Aini", "Surat Pernyataan Inventaris - Nur 'Aini.pdf"],
    ['A/B: "C"', 'Surat Pernyataan Inventaris - A B C.pdf'],
    ['../..', 'Surat Pernyataan Inventaris - .. ...pdf'],
  ])('%s', (name, expected) => {
    expect(handoverPdfFileName(name)).toBe(expected);
  });
});

describe('createZip()', () => {
  it('makes an archive that unzip accepts, with intact names and contents', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-test-'));
    try {
      const file = path.join(dir, 'letters.zip');
      fs.writeFileSync(
        file,
        createZip([
          { name: 'Surat - Budi.pdf', data: Buffer.from('one') },
          { name: 'Surat - José.pdf', data: Buffer.alloc(100_000, 7) },
        ]),
      );
      expect(execFileSync('unzip', ['-t', file]).toString()).toContain('No errors detected');
      expect(execFileSync('unzip', ['-p', file, 'Surat - Budi.pdf']).toString()).toBe('one');
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });
});
