/**
 * Integration tests for the location tree (real PostgreSQL): which level goes
 * where, one showroom per district, and where assets may be placed.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { prisma } from '../../lib/prisma.js';
import { disconnect, resetSmsDatabase, type SmsTestWorld } from '../../test/integration/sms-fixtures.js';
import { seedRegions } from '../regions/seed.js';
import { listCities, listDistricts } from '../regions/service.js';
import { assertAssetLocation, inCity } from './structure.js';
import { LOCATION_IMPORT_COLUMNS } from './import-excel.js';
import { importLocations } from './import-service.js';
import { archiveLocation, createLocation, reactivateLocation, updateLocation } from './service.js';
import type { CreateLocationInput } from './schema.js';

const MEDAN_SATRIA = '32.75.06';
const CICENDO = '32.73.06';
const BEKASI = '32.75';

let world: SmsTestWorld;
let userId: string;

beforeAll(async () => {
  await seedRegions(prisma);
}, 60_000);

beforeEach(async () => {
  world = await resetSmsDatabase();
  userId = world.centralOps.id;
});

afterAll(async () => {
  await disconnect();
});

let counter = 0;
function create(input: Partial<CreateLocationInput>) {
  counter += 1;
  return createLocation(
    { name: `Location ${counter}`, code: `LOC-${counter}`, type: 'OTHER', level: 'SITE', ...input },
    userId,
  );
}
const showroom = (districtCode = MEDAN_SATRIA) => create({ districtCode, holdsStock: true });
const rejects = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ code });

describe('regions', () => {
  it('has every city and its districts, and loading twice changes nothing', async () => {
    const before = await prisma.district.count();
    await seedRegions(prisma);
    expect(await prisma.district.count()).toBe(before);

    const cities = await listCities();
    expect(cities).toHaveLength(514);
    expect(cities.find((c) => c.code === BEKASI)?.name).toBe('Kota Bekasi');
    const districts = await listDistricts('32.73');
    expect(districts.find((d) => d.code === CICENDO)?.name).toBe('Cicendo');
  });
});

describe('levels', () => {
  it('copies city and province from the district', async () => {
    const site = await showroom();
    expect(site).toMatchObject({ city: 'Kota Bekasi', province: 'Jawa Barat', holdsStock: true });
  });

  it('rejects a level under the wrong parent', async () => {
    const site = await showroom();
    const area = await create({ level: 'AREA', parentId: site.id });

    await rejects(create({ level: 'AREA' }), 'INVALID_PARENT_LEVEL');
    await rejects(create({ level: 'AREA', parentId: area.id }), 'INVALID_PARENT_LEVEL');
    await rejects(create({ districtCode: CICENDO, parentId: site.id }), 'INVALID_PARENT_LEVEL');
    await rejects(create({ level: 'REGION', parentId: site.id }), 'INVALID_PARENT_LEVEL');
  });

  it('requires a district on a site, and a site for stock', async () => {
    const site = await showroom();
    await rejects(create({}), 'DISTRICT_REQUIRED');
    await rejects(create({ districtCode: '99.99.99' }), 'DISTRICT_NOT_FOUND');
    await rejects(create({ level: 'AREA', parentId: site.id, holdsStock: true }), 'STOCK_NEEDS_SITE');
  });

  it('does not let a site with sub-areas change level', async () => {
    const site = await showroom();
    await create({ level: 'AREA', parentId: site.id });
    await rejects(
      updateLocation(site.id, { level: 'REGION', holdsStock: false }, userId),
      'LOCATION_HAS_CHILDREN',
    );
  });
});

describe('one showroom per district', () => {
  it('rejects a second showroom, but allows a site without stock', async () => {
    await showroom();
    await rejects(showroom(), 'DISTRICT_HAS_SHOWROOM');
    const office = await create({ districtCode: MEDAN_SATRIA });
    await rejects(updateLocation(office.id, { holdsStock: true }, userId), 'DISTRICT_HAS_SHOWROOM');
  });

  it('lets only one of two simultaneous saves through', async () => {
    const results = await Promise.allSettled([showroom(), showroom()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('frees the district when archived, and checks again when reactivated', async () => {
    const first = await showroom();
    await archiveLocation(first.id, null, userId, []);
    await showroom();
    await rejects(reactivateLocation(first.id, userId), 'DISTRICT_HAS_SHOWROOM');
  });
});

describe('archiving', () => {
  it('is blocked while there are active sub-areas or motorcycles', async () => {
    const site = await showroom();
    await create({ level: 'AREA', parentId: site.id });
    await rejects(archiveLocation(site.id, null, userId, []), 'LOCATION_HAS_ACTIVE_CHILDREN');

    const withStock = await showroom(CICENDO);
    await prisma.smsUnit.create({
      data: {
        vin: 'MHWSTRUCT00000001',
        variantId: world.variant.id,
        status: 'AVAILABLE',
        physicalLocationId: withStock.id,
        responsibleShowroomId: withStock.id,
        createdByUserId: userId,
      },
    });
    await rejects(archiveLocation(withStock.id, null, userId, []), 'LOCATION_HAS_STOCK');
    await rejects(updateLocation(withStock.id, { holdsStock: false }, userId), 'LOCATION_HAS_STOCK');
  });
});

describe('placing assets', () => {
  it('accepts a site or sub-area, not a region or an archived location', async () => {
    const site = await showroom();
    const area = await create({ level: 'AREA', parentId: site.id });
    const region = await create({ level: 'REGION' });
    await assertAssetLocation(site.id);
    await assertAssetLocation(area.id);
    await rejects(assertAssetLocation(region.id), 'LOCATION_IS_REGION');
    await archiveLocation(area.id, null, userId, []);
    await rejects(assertAssetLocation(area.id), 'LOCATION_ARCHIVED');
  });

  it('finds the sub-areas of a site by city', async () => {
    const site = await showroom();
    const area = await create({ level: 'AREA', parentId: site.id });
    await showroom(CICENDO);
    const found = await prisma.location.findMany({ where: inCity(BEKASI), select: { id: true } });
    expect(found.map((l) => l.id).sort()).toEqual([site.id, area.id].sort());
  });
});

describe('import', () => {
  async function sheet(rows: Record<string, string>[]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet('Locations');
    const headers = LOCATION_IMPORT_COLUMNS.map((c) => c.header);
    ws.addRow(headers);
    for (const row of rows) ws.addRow(headers.map((h) => row[h] ?? ''));
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  it('creates parents first, finds the district by name, and skips known codes', async () => {
    const file = await sheet([
      { 'Name*': 'Lantai 1', 'Code*': 'IMP-L1', 'Level*': 'AREA', 'Type*': 'OTHER', 'Parent Code': 'IMP' },
      {
        'Name*': 'Sudirman',
        'Code*': 'IMP',
        'Level*': 'SITE',
        'Type*': 'SHOWROOM',
        City: 'Kota Bekasi',
        District: 'Medansatria',
        'Keeps Stock': 'yes',
      },
      { 'Name*': 'Lost', 'Code*': 'IMP-X', 'Level*': 'AREA', 'Type*': 'OTHER', 'Parent Code': 'NOPE' },
    ]);

    const first = await importLocations(file, userId);
    expect(first.parseErrors).toEqual([]);
    expect(first.created.map((r) => r.code)).toEqual(['IMP', 'IMP-L1']);
    expect(first.failed.map((r) => r.code)).toEqual(['IMP-X']);
    const site = await prisma.location.findUniqueOrThrow({ where: { code: 'IMP' } });
    expect(site).toMatchObject({ districtCode: MEDAN_SATRIA, holdsStock: true });

    const second = await importLocations(file, userId);
    expect(second.created).toEqual([]);
    expect(second.skipped).toHaveLength(2);
  });
});
