import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';

interface RegionRow {
  code: string;
  name: string;
}

/** "32" → province, "32.75" → city, "32.75.06" → district. */
function readRegions(): { provinces: RegionRow[]; cities: RegionRow[]; districts: RegionRow[] } {
  const file = path.join(__dirname, '../../../prisma/data/regions.tsv');
  const rows = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [code, name] = line.split('\t');
      if (!code || !name) throw new Error(`Malformed line in regions.tsv: "${line}"`);
      return { code, name };
    });
  const depth = (n: number) => rows.filter((r) => r.code.split('.').length === n);
  return { provinces: depth(1), cities: depth(2), districts: depth(3) };
}

/**
 * Load the provinces, cities and districts of Indonesia. Safe to run again:
 * names are refreshed and nothing is deleted, so locations keep their link.
 */
export async function seedRegions(prisma: PrismaClient) {
  const { provinces, cities, districts } = readRegions();
  const codes = (rows: RegionRow[]) => rows.map((r) => r.code);
  const names = (rows: RegionRow[]) => rows.map((r) => r.name);
  const parents = (rows: RegionRow[]) => rows.map((r) => r.code.slice(0, r.code.lastIndexOf('.')));

  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT INTO provinces (code, name)
      SELECT * FROM unnest(${codes(provinces)}::text[], ${names(provinces)}::text[])
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name`,
    prisma.$executeRaw`
      INSERT INTO cities (code, name, province_code)
      SELECT * FROM unnest(${codes(cities)}::text[], ${names(cities)}::text[], ${parents(cities)}::text[])
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name`,
    prisma.$executeRaw`
      INSERT INTO districts (code, name, city_code)
      SELECT * FROM unnest(${codes(districts)}::text[], ${names(districts)}::text[], ${parents(districts)}::text[])
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name`,
  ]);
  console.log(
    `  ✓ ${provinces.length} provinces, ${cities.length} cities, ${districts.length} districts`,
  );
}
