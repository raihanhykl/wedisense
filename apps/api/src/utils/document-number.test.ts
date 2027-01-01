import { describe, it, expect, vi } from 'vitest';
import {
  formatHandoverFormNumber,
  generateHandoverFormNumbers,
  todayInJakarta,
  DOCUMENT_TYPE_SPI,
} from './document-number.js';

const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const DATE = day(2026, 12, 22);

type Tx = Parameters<typeof generateHandoverFormNumbers>[0];

describe('formatHandoverFormNumber()', () => {
  it.each([
    [1, '001/SPI/WNET/XII/2026'],
    [42, '042/SPI/WNET/XII/2026'],
    [999, '999/SPI/WNET/XII/2026'],
    // Padding is a minimum width, not a cap.
    [1000, '1000/SPI/WNET/XII/2026'],
  ])('writes letter %i as %s', (sequence, expected) => {
    expect(formatHandoverFormNumber(sequence, DATE)).toBe(expected);
  });

  it('maps every month to the correct Roman numeral', () => {
    const expected = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    expected.forEach((roman, i) => {
      // The first and last day catch time zone slips in either direction.
      expect(formatHandoverFormNumber(1, day(2026, i + 1, 1))).toBe(`001/SPI/WNET/${roman}/2026`);
      expect(formatHandoverFormNumber(1, day(2026, i + 2, 0))).toBe(`001/SPI/WNET/${roman}/2026`);
    });
  });

  it('throws rather than emitting "undefined" into a document number', () => {
    expect(() => formatHandoverFormNumber(1, new Date('nope'))).toThrow(/invalid date/i);
  });
});

describe('todayInJakarta()', () => {
  it('is already the next day (and year) in Jakarta from 17:00 UTC', () => {
    expect(todayInJakarta(new Date('2026-12-31T16:59:59Z'))).toEqual(day(2026, 12, 31));
    expect(todayInJakarta(new Date('2026-12-31T17:00:00Z'))).toEqual(day(2027, 1, 1));
  });
});

describe('generateHandoverFormNumbers()', () => {
  const makeTx = (last: number) => ({
    $queryRaw: vi.fn().mockResolvedValue([{ current_sequence: last }]),
  });

  it('returns the consecutive numbers that end at the new counter value', async () => {
    const tx = makeTx(7);
    expect(await generateHandoverFormNumbers(tx as unknown as Tx, DATE, 3)).toEqual([
      '005/SPI/WNET/XII/2026',
      '006/SPI/WNET/XII/2026',
      '007/SPI/WNET/XII/2026',
    ]);
    // Tagged-template call: (strings, ...values) — values carry the bindings.
    const values = tx.$queryRaw.mock.calls[0]!.slice(1);
    expect(values).toEqual([DOCUMENT_TYPE_SPI, 2026, 3, 3]);
  });

  it('throws when the UPSERT returns no row', async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValue([]) };
    await expect(generateHandoverFormNumbers(tx as unknown as Tx, DATE, 1)).rejects.toThrow(
      /returned no row/i,
    );
  });

  it('refuses an invalid date before touching the database', async () => {
    const tx = makeTx(1);
    await expect(
      generateHandoverFormNumbers(tx as unknown as Tx, new Date('nope'), 1),
    ).rejects.toThrow(/invalid date/i);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });
});
