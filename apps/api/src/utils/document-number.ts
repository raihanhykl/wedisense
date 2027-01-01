import type { prisma } from '../lib/prisma.js';

type PrismaTransactionClient = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

// ── SMS return-request numbers ─────────────────────────────────────────────

/** Document type key for cross-branch return request numbers: `RET-YYYYMMDD-NNNN`. */
export const DOCUMENT_TYPE_RET = 'RET';

/**
 * Indonesian administrative letters number their month in Roman numerals.
 * Indexed by `Date#getMonth()` (0-based), so January is at index 0.
 */
const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;

/** Document type key of handover letters: "Surat Pernyataan Inventaris". */
export const DOCUMENT_TYPE_SPI = 'SPI';

/** Company segment of handover letter numbers (Wedison New Energy Technology). */
const HANDOVER_COMPANY_CODE = 'WNET';

/**
 * Today's date in Jakarta as UTC midnight, the way Prisma reads and writes
 * date-only columns. The server's own time zone never matters.
 */
export function todayInJakarta(now: Date = new Date()): Date {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()));
}

/**
 * `001/SPI/WNET/XII/2026`. `date` is a date-only value (UTC midnight).
 * Three digits is a minimum, not a cap: the 1000th letter reads `1000/…`.
 */
export function formatHandoverFormNumber(sequence: number, date: Date): string {
  const month = ROMAN_MONTHS[date.getUTCMonth()];
  if (!month) {
    // An Invalid Date would otherwise print "undefined" in a legal document number.
    throw new Error(`Cannot format handover form number: invalid date ${String(date)}`);
  }
  const seq = String(sequence).padStart(3, '0');
  return `${seq}/${DOCUMENT_TYPE_SPI}/${HANDOVER_COMPANY_CODE}/${month}/${date.getUTCFullYear()}`;
}

/**
 * Allocates `count` consecutive letter numbers for the year of `date`.
 *
 * The single UPSERT makes Postgres serialise concurrent writers on the
 * `(document_type, year)` row, so two people creating letters at once never
 * get the same number. MUST run on the caller's transaction: a later failure
 * then rolls the counter back instead of leaving a gap.
 */
export async function generateHandoverFormNumbers(
  tx: PrismaTransactionClient,
  date: Date,
  count: number,
): Promise<string[]> {
  const year = date.getUTCFullYear();
  if (!Number.isFinite(year)) {
    throw new Error(`Cannot generate handover form number: invalid date ${String(date)}`);
  }

  const rows = await tx.$queryRaw<Array<{ current_sequence: number }>>`
    INSERT INTO document_number_sequences (id, document_type, year, current_sequence)
    VALUES (gen_random_uuid(), ${DOCUMENT_TYPE_SPI}, ${year}, ${count})
    ON CONFLICT (document_type, year)
    DO UPDATE SET current_sequence = document_number_sequences.current_sequence + ${count}
    RETURNING current_sequence
  `;

  const last = rows[0]?.current_sequence;
  if (last === undefined) {
    throw new Error('Document number sequence UPSERT returned no row');
  }
  return Array.from({ length: count }, (_, i) =>
    formatHandoverFormNumber(last - count + 1 + i, date),
  );
}

// ── Return-request number generation ───────────────────────────────────────

/**
 * Allocates the next return-request number for the given date, atomically.
 *
 * Format: `RET-YYYYMMDD-NNNN` (four-digit daily sequence, e.g. `RET-20261120-0001`).
 * The sequence resets each calendar day (keyed on year AND the day-of-year
 * via the `year` column reused as `YYYYMMDD` integer).
 *
 * MUST be called inside a transaction.
 */
export async function generateReturnRequestNumber(
  tx: PrismaTransactionClient,
  date: Date,
): Promise<string> {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const yyyymmdd = Number(`${year}${month}${day}`);

  const rows = await tx.$queryRaw<Array<{ current_sequence: number }>>`
    INSERT INTO document_number_sequences (id, document_type, year, current_sequence)
    VALUES (gen_random_uuid(), ${DOCUMENT_TYPE_RET}, ${yyyymmdd}, 1)
    ON CONFLICT (document_type, year)
    DO UPDATE SET current_sequence = document_number_sequences.current_sequence + 1
    RETURNING current_sequence
  `;

  const sequence = rows[0]?.current_sequence;
  if (sequence === undefined) {
    throw new Error('Return request number sequence UPSERT returned no row');
  }

  const seq = String(sequence).padStart(4, '0');
  return `${DOCUMENT_TYPE_RET}-${year}${month}${day}-${seq}`;
}
