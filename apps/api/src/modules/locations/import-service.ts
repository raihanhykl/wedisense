import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error-handler.js';
import {
  parseLocationImportSheet,
  type ImportParseError,
  type LocationImportRow,
} from './import-excel.js';
import { createLocation } from './service.js';

/**
 * Bulk-import locations from an .xlsx buffer. Rows are created one by one
 * through `createLocation`, so an import obeys the same rules as the form,
 * and parents come before the locations inside them whatever the sheet's
 * order. A row that fails does not stop the others; a code that already
 * exists is skipped, so the same sheet can be uploaded again.
 *
 * Sync by design: 500 rows per sheet at most.
 */

const MAX_ROWS = 500;

export interface ImportResult {
  /** Rows we inserted as new location records. */
  created: { rowIndex: number; id: string; name: string; code: string }[];
  /** Rows we left alone because a location with the same code already exists. */
  skipped: { rowIndex: number; code: string; reason: string }[];
  /** Rows we couldn't insert or wire up. */
  failed: { rowIndex: number; code: string; reason: string }[];
  /** Field-level parse/validation errors. When non-empty the whole sheet was
   *  rejected and no rows were committed. */
  parseErrors: ImportParseError[];
}

export async function importLocations(
  buffer: Buffer,
  userId: string,
): Promise<ImportResult> {
  const { rows, errors } = await parseLocationImportSheet(buffer);

  if (errors.length > 0) {
    return { created: [], skipped: [], failed: [], parseErrors: errors };
  }

  if (rows.length === 0) {
    throw new AppError(
      400,
      'EMPTY_SHEET',
      'No data rows found in the workbook. Check that the second row onwards is filled.',
    );
  }

  if (rows.length > MAX_ROWS) {
    throw new AppError(
      400,
      'TOO_MANY_ROWS',
      `Sheet has ${rows.length} rows; limit is ${MAX_ROWS}. Split the file and try again.`,
    );
  }

  const codes = rows.map((r) => r.code);
  const existing = await prisma.location.findMany({
    where: { code: { in: codes }, deletedAt: null },
    select: { id: true, code: true },
  });
  const existingByCode = new Map(existing.map((l) => [l.code, l.id]));

  const result: ImportResult = {
    created: [],
    skipped: [],
    failed: [],
    parseErrors: [],
  };

  const codeToId = new Map<string, string>(existingByCode);
  const findDistrict = await loadDistrictFinder(rows);

  for (const row of parentsFirst(rows)) {
    if (existingByCode.has(row.code)) {
      result.skipped.push({
        rowIndex: row.rowIndex,
        code: row.code,
        reason: 'Location with this code already exists',
      });
      continue;
    }

    try {
      const parentId = row.parentCode ? codeToId.get(row.parentCode) : undefined;
      if (row.parentCode && !parentId) {
        throw new AppError(
          400,
          'PARENT_NOT_FOUND',
          `Parent code "${row.parentCode}" was not found, or could not be created`,
        );
      }
      const created = await createLocation(
        {
          name: row.name,
          code: row.code,
          level: row.level,
          type: row.type,
          parentId,
          address: row.address,
          districtCode: row.level === 'SITE' ? findDistrict(row) : null,
          holdsStock: row.holdsStock,
          isActive: row.isActive,
        },
        userId,
      );
      codeToId.set(created.code, created.id);
      result.created.push({
        rowIndex: row.rowIndex,
        id: created.id,
        name: created.name,
        code: created.code,
      });
    } catch (err) {
      result.failed.push({
        rowIndex: row.rowIndex,
        code: row.code,
        reason: err instanceof AppError ? err.message : 'Could not be saved',
      });
    }
  }

  return result;
}

/** Rows ordered so that a parent in the sheet precedes what is inside it. */
function parentsFirst(rows: LocationImportRow[]): LocationImportRow[] {
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const ordered = new Set<LocationImportRow>();
  const visit = (row: LocationImportRow, path: Set<string>) => {
    if (ordered.has(row) || path.has(row.code)) return;
    const parent = row.parentCode ? byCode.get(row.parentCode) : undefined;
    if (parent) visit(parent, path.add(row.code));
    ordered.add(row);
  };
  rows.forEach((row) => visit(row, new Set()));
  return [...ordered];
}

/** "Kota Adm. Jakarta Selatan", "Medan Satria" → comparable text. */
function normalise(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function withoutKind(city: string): string {
  return city.replace(/^(kota administrasi|kabupaten administrasi|kota|kabupaten|kab\.?)\s+/i, '');
}

/** Finds a district by the city and district names typed in the sheet. */
async function loadDistrictFinder(rows: LocationImportRow[]) {
  const cities = rows.some((r) => r.level === 'SITE')
    ? await prisma.city.findMany({
        select: { name: true, districts: { select: { code: true, name: true } } },
      })
    : [];

  return (row: LocationImportRow): string => {
    const typed = row.city ?? '';
    const exact = cities.filter((c) => normalise(c.name) === normalise(typed));
    const matches = exact.length
      ? exact
      : cities.filter((c) => normalise(withoutKind(c.name)) === normalise(withoutKind(typed)));
    if (matches.length === 0) {
      throw new AppError(400, 'CITY_NOT_FOUND', `City "${typed}" is not in the Districts sheet`);
    }
    if (matches.length > 1) {
      throw new AppError(
        400,
        'CITY_AMBIGUOUS',
        `City "${typed}" can be ${matches.map((c) => c.name).join(' or ')}. Write the full name.`,
      );
    }
    const city = matches[0]!;
    const district = city.districts.find((d) => normalise(d.name) === normalise(row.district ?? ''));
    if (!district) {
      throw new AppError(
        400,
        'DISTRICT_NOT_FOUND',
        `District "${row.district ?? ''}" is not in ${city.name}`,
      );
    }
    return district.code;
  };
}
