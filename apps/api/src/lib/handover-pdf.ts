import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import handoverCopy from '@wedisense/shared/locales/id/handover.json';

/**
 * "Surat Pernyataan & Serah Terima Inventaris Perusahaan", laid out like the
 * company's own template. Always Indonesian, whatever the operator's UI
 * language: it is a legal record signed by Indonesian staff. The wording lives
 * in the shared locale package.
 */
const COPY = handoverCopy.document;

// Page geometry in points; A4 = 595.28 × 841.89.
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 62;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const LOGO_TOP = 30;
const LOGO_WIDTH = 78;
const LOGO_MAX_HEIGHT = 46;
const BODY_TOP = 92;
const BODY_BOTTOM = PAGE_HEIGHT - 44;

/** Same relative position from src/lib (tsx) and dist/lib (node). */
const ASSETS = path.resolve(__dirname, '..', '..', 'assets');
const DEFAULT_LOGO = path.join(ASSETS, 'letter-logo.png');
// Carlito has the metrics of Calibri, which the company template uses.
// Embedded, so the letter looks the same in every viewer and printer.
const FONT = path.join(ASSETS, 'fonts', 'Carlito-Regular.ttf');
const FONT_BOLD = path.join(ASSETS, 'fonts', 'Carlito-Bold.ttf');
const TEXT_SIZE = 10;
const INK = '#1f2937';
const MUTED = '#9ca3af';
const TABLE_GREEN = '#0f5c3a';
const TABLE_STRIPE = '#f3f4f6';
const TABLE_BORDER = '#c9cdd3';

export type HandoverPdfType =
  | 'COMPANY_TO_EMPLOYEE'
  | 'EMPLOYEE_TO_EMPLOYEE'
  | 'EMPLOYEE_TO_COMPANY';

export interface HandoverPdfSignatory {
  name: string;
  jobPosition: string | null;
}

export interface HandoverPdfItem {
  itemType: string | null;
  specification: string | null;
  /** Null for additional items that are not registered in the AMS. */
  assetNumber: string | null;
  serialNumber: string | null;
  condition: string;
  itemNotes: string | null;
}

export interface HandoverPdfData {
  formNumber: string;
  handoverType: HandoverPdfType;
  /** Date-only value (UTC midnight). */
  letterDate: Date;
  /** Legal name, e.g. "PT Wedison New Energy Technology". */
  companyName: string;
  /** PNG/JPEG on disk; the Wedison logo is used when null or unreadable. */
  logoPath: string | null;
  /** The employee making the statement: the receiver, or whoever returns the items. */
  employee: { name: string; employeeId: string; department: string | null };
  /** Who used the items before, for employee-to-employee handovers. */
  previousHolder: string | null;
  companySignatory: HandoverPdfSignatory;
  acknowledgedBy: HandoverPdfSignatory | null;
  items: HandoverPdfItem[];
}

// ── Text helpers ────────────────────────────────────────────────────────────

function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/** From an explicit month table: `Intl` falls back to English on small-icu Node builds. */
function formatLetterDate(date: Date): string {
  return `${date.getUTCDate()} ${COPY.months[date.getUTCMonth()] ?? ''} ${date.getUTCFullYear()}`;
}

/** "Surat Pernyataan Inventaris - Nama Karyawan.pdf", safe on every OS. */
export function handoverPdfFileName(employeeName: string): string {
  const name = employeeName
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${interpolate(COPY.fileName, { name: name || '-' })}.pdf`;
}

/** Draws a paragraph in which `**…**` marks bold text. */
function drawRichText(doc: PDFKit.PDFDocument, text: string, lineGap: number): void {
  const parts = text.split('**').map((value, i) => ({ value, bold: i % 2 === 1 }));
  const visible = parts.filter((p) => p.value !== '');
  doc.fontSize(TEXT_SIZE).fillColor(INK);
  visible.forEach((part, i) => {
    doc.font(part.bold ? FONT_BOLD : FONT);
    const options = { width: CONTENT_WIDTH, lineGap, continued: i < visible.length - 1 };
    if (i === 0) doc.text(part.value, MARGIN_X, doc.y, options);
    else doc.text(part.value, options);
  });
}

// ── Page furniture ──────────────────────────────────────────────────────────

function drawLogo(doc: PDFKit.PDFDocument, logoPath: string | null): void {
  for (const candidate of [logoPath, DEFAULT_LOGO]) {
    if (!candidate || !fs.existsSync(candidate)) continue;
    try {
      doc.image(candidate, MARGIN_X - 22, LOGO_TOP, { fit: [LOGO_WIDTH, LOGO_MAX_HEIGHT] });
      return;
    } catch {
      // An unreadable upload must not block the letter; try the next one.
    }
  }
}

function addLetterPage(doc: PDFKit.PDFDocument, data: HandoverPdfData): void {
  doc.addPage();
  drawLogo(doc, data.logoPath);
  doc.x = MARGIN_X;
  doc.y = BODY_TOP;
}

function ensureRoom(doc: PDFKit.PDFDocument, data: HandoverPdfData, height: number): void {
  if (doc.y + height > BODY_BOTTOM) addLetterPage(doc, data);
}

// ── Table ───────────────────────────────────────────────────────────────────

// Slightly wider than the text, as in the template.
const TABLE_WIDTH = CONTENT_WIDTH + 24;
const TABLE_X = MARGIN_X - 12;
const COLUMNS = [
  { header: COPY.table.no, width: 26, center: true },
  { header: COPY.table.itemType, width: 72, center: false },
  { header: COPY.table.specification, width: TABLE_WIDTH - 26 - 72 - 104 - 88 - 84, center: false },
  { header: COPY.table.assetNumber, width: 104, center: false },
  { header: COPY.table.serialNumber, width: 88, center: false },
  { header: COPY.table.condition, width: 84, center: false },
];
const CELL_X = 5;
const CELL_Y = 6;
const TABLE_SIZE = 9;

function drawTableRow(
  doc: PDFKit.PDFDocument,
  cells: string[],
  y: number,
  height: number,
  style: 'header' | 'plain' | 'stripe',
): void {
  const header = style === 'header';
  const fill = header ? TABLE_GREEN : style === 'stripe' ? TABLE_STRIPE : '#ffffff';
  let x = TABLE_X;
  COLUMNS.forEach((column, i) => {
    doc.lineWidth(0.6).rect(x, y, column.width, height).fillAndStroke(fill, TABLE_BORDER);
    const width = column.width - CELL_X * 2;
    const text = cells[i] || '-';
    doc.font(header ? FONT_BOLD : FONT).fontSize(TABLE_SIZE).fillColor(header ? '#ffffff' : INK);
    const textHeight = doc.heightOfString(text, { width });
    doc.text(text, x + CELL_X, y + (height - textHeight) / 2 + 0.5, {
      width,
      align: header || column.center ? 'center' : 'left',
    });
    x += column.width;
  });
}

function rowHeight(doc: PDFKit.PDFDocument, cells: string[], bold: boolean): number {
  doc.font(bold ? FONT_BOLD : FONT).fontSize(TABLE_SIZE);
  const heights = COLUMNS.map((column, i) =>
    doc.heightOfString(cells[i] || '-', { width: column.width - CELL_X * 2 }),
  );
  return Math.max(...heights) + CELL_Y * 2;
}

function itemCells(item: HandoverPdfItem, index: number): string[] {
  const conditions = COPY.condition as Record<string, string | undefined>;
  const condition = conditions[item.condition] ?? item.condition;
  return [
    String(index + 1),
    item.itemType ?? '',
    item.specification ?? '',
    item.assetNumber ?? '',
    item.serialNumber ?? '',
    item.itemNotes ? `${condition}\n${item.itemNotes}` : condition,
  ];
}

function drawTable(doc: PDFKit.PDFDocument, data: HandoverPdfData): void {
  const headerCells = COLUMNS.map((c) => c.header);
  const headerHeight = rowHeight(doc, headerCells, true) + 4;
  const drawHeader = () => {
    const y = doc.y;
    drawTableRow(doc, headerCells, y, headerHeight, 'header');
    doc.y = y + headerHeight;
  };

  const rows = data.items.map(itemCells).map((cells) => ({ cells, height: rowHeight(doc, cells, false) }));
  // Never leave the heading alone at the foot of a page.
  ensureRoom(doc, data, headerHeight + (rows[0]?.height ?? 0));
  drawHeader();
  rows.forEach(({ cells, height }, i) => {
    if (doc.y + height > BODY_BOTTOM) {
      addLetterPage(doc, data);
      drawHeader();
    }
    const y = doc.y;
    drawTableRow(doc, cells, y, height, i % 2 === 1 ? 'stripe' : 'plain');
    doc.y = y + height;
  });
  doc.x = MARGIN_X;
}

// ── Signatures ──────────────────────────────────────────────────────────────

interface SignatureBlock {
  heading: string;
  subheading: string;
  name: string;
  jobPosition: string | null;
  stampDuty: boolean;
}

/** Accepting responsibility for the items is what the duty stamp is for. */
function signatureBlocks(data: HandoverPdfData): SignatureBlock[] {
  const s = COPY.signatures;
  const isReturn = data.handoverType === 'EMPLOYEE_TO_COMPANY';
  const employee: SignatureBlock = {
    heading: isReturn ? s.handedOverBy : s.receivedBy,
    subheading: s.employee,
    name: `( ${data.employee.name} )`,
    jobPosition: null,
    stampDuty: !isReturn,
  };
  const company: SignatureBlock = {
    heading: isReturn ? s.receivedBy : s.handedOverBy,
    subheading: data.companyName,
    name: `( ${data.companySignatory.name} )`,
    jobPosition: data.companySignatory.jobPosition,
    stampDuty: false,
  };
  const acknowledged: SignatureBlock = {
    heading: s.acknowledgedBy,
    subheading: data.companyName,
    // Without a name the line stays open, to be filled in by hand.
    name: data.acknowledgedBy ? `( ${data.acknowledgedBy.name} )` : `( ${'.'.repeat(34)} )`,
    jobPosition: data.acknowledgedBy?.jobPosition ?? null,
    stampDuty: false,
  };
  return [...(isReturn ? [employee, company] : [company, employee]), acknowledged];
}

const SIGN_SPACE = 66;
const SIGN_GAP = 10;
const SIGN_WIDTH = (TABLE_WIDTH - SIGN_GAP * 2) / 3;
const SIGN_SIZE = 9.5;

function signatureHeights(doc: PDFKit.PDFDocument, blocks: SignatureBlock[]) {
  const options = { width: SIGN_WIDTH, align: 'center' as const };
  doc.font(FONT_BOLD).fontSize(SIGN_SIZE);
  const head = Math.max(
    ...blocks.map((b) => doc.heightOfString(`${b.heading}\n${b.subheading}`, options)),
  );
  const foot = Math.max(
    ...blocks.map((b) => doc.heightOfString([b.name, b.jobPosition].filter(Boolean).join('\n'), options)),
  );
  return { head, foot, total: head + SIGN_SPACE + foot };
}

function drawSignatures(doc: PDFKit.PDFDocument, blocks: SignatureBlock[]): void {
  const { head, total } = signatureHeights(doc, blocks);
  const top = doc.y;
  blocks.forEach((block, i) => {
    const x = TABLE_X + i * (SIGN_WIDTH + SIGN_GAP);
    const options = { width: SIGN_WIDTH, align: 'center' as const };
    doc.font(FONT_BOLD).fontSize(SIGN_SIZE).fillColor(INK);
    doc.text(`${block.heading}\n${block.subheading}`, x, top, options);
    if (block.stampDuty) {
      doc.font(FONT).fontSize(8.5).fillColor(MUTED);
      doc.text(COPY.signatures.stampDuty, x, top + head + SIGN_SPACE / 2 - 4, options);
    }
    doc.font(FONT_BOLD).fontSize(SIGN_SIZE).fillColor(INK);
    doc.text(block.name, x, top + head + SIGN_SPACE, options);
    if (block.jobPosition) doc.font(FONT).text(block.jobPosition, x, doc.y, options);
  });
  doc.y = top + total;
}

// ── Letter ──────────────────────────────────────────────────────────────────

function drawLetter(doc: PDFKit.PDFDocument, data: HandoverPdfData): void {
  const kind = data.handoverType === 'EMPLOYEE_TO_COMPANY' ? 'RETURN' : 'RECEIVE';
  addLetterPage(doc, data);

  doc.font(FONT_BOLD).fontSize(14).fillColor(INK);
  doc.text(COPY.title[kind], MARGIN_X, doc.y, {
    width: CONTENT_WIDTH,
    align: 'center',
    underline: true,
  });
  doc.fontSize(11).text(`${COPY.numberLabel}: ${data.formNumber}`, MARGIN_X, doc.y + 4, {
    width: CONTENT_WIDTH,
    align: 'center',
  });

  doc.font(FONT).fontSize(TEXT_SIZE).text(COPY.opening, MARGIN_X, doc.y + 16);
  doc.y += 8;
  const fields: Array<[string, string]> = [
    [COPY.fields.name, data.employee.name],
    [COPY.fields.employeeId, data.employee.employeeId],
    [COPY.fields.department, data.employee.department ?? '.'.repeat(48)],
  ];
  for (const [label, value] of fields) {
    const y = doc.y;
    doc.font(FONT_BOLD).text(label, MARGIN_X, y, { width: 112 });
    doc.text(':', MARGIN_X + 114, y);
    doc.font(FONT).text(value, MARGIN_X + 122, y, { width: CONTENT_WIDTH - 122 });
    doc.y += 5;
  }

  doc.y += 6;
  drawRichText(
    doc,
    interpolate(COPY.statement[data.handoverType], {
      company: data.companyName,
      previousHolder: data.previousHolder ?? '-',
    }),
    3,
  );
  doc.y += 8;
  drawTable(doc, data);
  doc.y += 14;

  if (kind === 'RECEIVE') {
    const terms = COPY.terms.map((t) => interpolate(t, { company: data.companyName }));
    const termOptions = { width: CONTENT_WIDTH - 20, lineGap: 1.5 };
    const heightOf = (text: string) =>
      doc.font(FONT).fontSize(TEXT_SIZE).heightOfString(text, termOptions);

    // The heading stays with its first clause.
    ensureRoom(doc, data, 20 + heightOf(terms[0] ?? ''));
    doc.font(FONT_BOLD).fontSize(TEXT_SIZE).fillColor(INK);
    doc.text(COPY.termsIntro, MARGIN_X, doc.y, { width: CONTENT_WIDTH });
    doc.y += 5;
    terms.forEach((term, i) => {
      ensureRoom(doc, data, heightOf(term));
      const y = doc.y;
      doc.font(FONT_BOLD).fontSize(TEXT_SIZE).fillColor(INK).text(`${i + 1}.`, MARGIN_X, y);
      doc.font(FONT).text(term, MARGIN_X + 20, y, termOptions);
      doc.y += 3.5;
    });
    doc.y += 5;
  }

  // Closing, date and signatures stay on one page: a page with nothing but
  // signatures would say nothing about what was signed.
  const blocks = signatureBlocks(data);
  const closing = COPY.closing[kind];
  const closingOptions = { width: CONTENT_WIDTH, lineGap: 2 };
  const closingHeight = doc.font(FONT).fontSize(TEXT_SIZE).heightOfString(closing, closingOptions);
  ensureRoom(doc, data, closingHeight + 12 + 12 + 14 + signatureHeights(doc, blocks).total);
  doc.font(FONT).fontSize(TEXT_SIZE).fillColor(INK).text(closing, MARGIN_X, doc.y, closingOptions);
  doc.text(`${COPY.place}, ${formatLetterDate(data.letterDate)}`, MARGIN_X, doc.y + 12, {
    width: CONTENT_WIDTH,
  });
  doc.y += 12;
  drawSignatures(doc, blocks);
}

/** Number and page count at the foot, only when a letter runs over one page. */
function drawPageNumbers(doc: PDFKit.PDFDocument, first: number, end: number, formNumber: string): void {
  const total = end - first;
  if (total < 2) return;
  for (let i = 0; i < total; i++) {
    doc.switchToPage(first + i);
    const page = interpolate(COPY.footer.page, { current: i + 1, total });
    doc.font(FONT).fontSize(8.5).fillColor(MUTED);
    doc.text(`${formNumber}  ·  ${page}`, MARGIN_X, PAGE_HEIGHT - 32, {
      width: CONTENT_WIDTH,
      align: 'center',
      lineBreak: false,
    });
  }
}

/** Renders one or more letters into a single PDF, each starting on its own page. */
export function renderHandoverLetters(letters: HandoverPdfData[]): Promise<Buffer> {
  const [first] = letters;
  if (!first) return Promise.reject(new Error('No letters to render'));

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      // Page breaks are ours: pdfkit's own would skip the logo.
      margins: { top: 0, bottom: 0, left: MARGIN_X, right: MARGIN_X },
      autoFirstPage: false,
      bufferPages: true,
      info: {
        Title:
          letters.length === 1
            ? handoverPdfFileName(first.employee.name).replace(/\.pdf$/, '')
            : interpolate(COPY.fileName, { name: `${letters.length}` }),
        Author: first.companyName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      for (const letter of letters) {
        const before = doc.bufferedPageRange().count;
        drawLetter(doc, letter);
        const after = doc.bufferedPageRange().count;
        drawPageNumbers(doc, before, after, letter.formNumber);
        doc.switchToPage(after - 1);
      }
      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
