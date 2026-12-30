/**
 * One-off: put the existing Wedison locations into the region > site >
 * sub-area structure, with a city and district for every site.
 *
 *   pnpm --filter api locations:normalize            show what would change
 *   pnpm --filter api locations:normalize --apply    change it
 *
 * Loads the region reference data first, matches locations by code, changes
 * everything in one transaction and writes an audit log per location. Assets,
 * movements and roles are not touched. Running it again changes nothing.
 */
import { Prisma, PrismaClient, type LocationLevel } from '@prisma/client';
import { seedRegions } from '../src/modules/regions/seed';

interface Target {
  level: LocationLevel;
  districtCode?: string;
  holdsStock?: boolean;
}

const site = (districtCode: string, holdsStock = true): Target => ({
  level: 'SITE',
  districtCode,
  holdsStock,
});
const REGION: Target = { level: 'REGION' };
const AREA: Target = { level: 'AREA' };

const TARGETS: Record<string, Target> = {
  JBDTBK: REGION,
  BKS: REGION,
  BDG: REGION,
  'PI-JKT': site('31.74.05'), // Kebayoran Lama, Jakarta Selatan
  'BGR-KRDN': site('32.01.01'), // Cibinong, Kab. Bogor
  'DPK-CLDG': site('32.76.08'), // Cilodong, Depok
  'MHY-BKS': site('32.75.01'), // Bekasi Timur, Kota Bekasi
  'PDN-BKS': site('32.75.11'), // Mustikajaya, Kota Bekasi
  'SDM-BKS': site('32.75.06'), // Medan Satria, Kota Bekasi
  'CKR-BKS': site('32.16.20', false), // factory — Cikarang Pusat, Kab. Bekasi
  'GB-BDG': site('32.17.06'), // Ngamprah, Kab. Bandung Barat
  'PK-BDG': site('32.73.06'), // Cicendo, Kota Bandung
  'DPS-BA': site('51.71.04'), // Denpasar Utara
  'PI-HO-L1': AREA,
  'PI-HO-L2': AREA,
  'PI-HO-L3': AREA,
  'PI-HO-L4': AREA,
  'PI-SR': AREA,
  'PI-SC': AREA,
  'GB-SR': AREA,
  'GB-SC': AREA,
};

const prisma = new PrismaClient();

async function main() {
  const apply = process.argv.includes('--apply');
  await seedRegions(prisma);

  const actor = await prisma.user.findFirst({
    where: { deletedAt: null, userRoles: { some: { role: { name: 'SUPER_ADMIN' } } } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!actor) throw new Error('No SUPER_ADMIN user to record the change under');

  await prisma.$transaction(async (tx) => {
    const locations = await tx.location.findMany({
      where: { deletedAt: null },
      orderBy: { code: 'asc' },
    });

    for (const location of locations) {
      const target = TARGETS[location.code];
      if (!target) {
        console.log(`?  ${location.code}  ${location.name}: not in this script, left as it is`);
        continue;
      }
      const district = target.districtCode
        ? await tx.district.findUniqueOrThrow({
            where: { code: target.districtCode },
            include: { city: { include: { province: true } } },
          })
        : null;
      const next = {
        level: target.level,
        districtCode: district?.code ?? null,
        city: district?.city.name ?? null,
        province: district?.city.province.name ?? null,
        holdsStock: target.holdsStock ?? false,
        // The old floors were archived because they looked like separate
        // locations. As sub-areas they are wanted again.
        isActive: target.level === 'AREA' ? true : location.isActive,
      };
      const changed = (Object.keys(next) as Array<keyof typeof next>).filter(
        (key) => next[key] !== location[key],
      );
      if (changed.length === 0) continue;

      const place = district ? `${district.name}, ${district.city.name}` : '';
      console.log(
        `${apply ? '✓' : '→'}  ${location.code}  ${location.name}: ${next.level}` +
          `${place && ` · ${place}`}${next.holdsStock ? ' · keeps stock' : ''}` +
          `${changed.includes('isActive') ? ' · reactivated' : ''}`,
      );
      if (!apply) continue;

      await tx.location.update({ where: { id: location.id }, data: next });
      const pick = (source: Partial<typeof next>) =>
        Object.fromEntries(changed.map((key) => [key, source[key] ?? null])) as Prisma.InputJsonObject;
      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: 'UPDATE',
          resourceType: 'Location',
          resourceId: location.id,
          oldValues: pick(location),
          newValues: pick(next),
        },
      });
    }
  });
  if (!apply) console.log('\nNothing was changed. Run again with --apply.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
