/**
 * The rules of the location tree, shared by AMS and SMS.
 *
 *   REGION  groups sites. Holds no assets and no stock.
 *   SITE    one address (showroom, office, factory). Has a district.
 *   AREA    a part of one site. Assets may sit here, motorcycle stock may not.
 *
 * Every write to `locations` goes through these checks, and every module that
 * puts an asset somewhere goes through `assertAssetLocation`.
 */
import type { LocationLevel, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error-handler.js';

/** Sites that keep motorcycle stock: the showrooms of SMS. */
export const STOCK_SITE_WHERE = {
  deletedAt: null,
  isActive: true,
  level: 'SITE',
  holdsStock: true,
} as const satisfies Prisma.LocationWhereInput;

/** Where an asset may be placed: an active site or sub-area. */
export const ASSET_LOCATION_WHERE = {
  deletedAt: null,
  isActive: true,
  level: { not: 'REGION' },
} as const satisfies Prisma.LocationWhereInput;

export function isStockSite(location: { level: LocationLevel; holdsStock: boolean }): boolean {
  return location.level === 'SITE' && location.holdsStock;
}

/** Sites in the city, and the sub-areas inside those sites. */
export function inCity(cityCode: string): Prisma.LocationWhereInput {
  const site: Prisma.LocationWhereInput = { district: { cityCode } };
  return { OR: [site, { parent: site }] };
}

/** Name of a location with the site it belongs to: enough to show it anywhere. */
export const locationRefSelect = {
  id: true,
  name: true,
  code: true,
  level: true,
  parent: { select: { id: true, name: true } },
} as const satisfies Prisma.LocationSelect;

/** Splits an asset's location into the site and the optional sub-area. */
export function siteAndArea(location: {
  name: string;
  level: LocationLevel;
  parent: { name: string } | null;
}): { site: string; area: string } {
  return location.level === 'AREA' && location.parent
    ? { site: location.parent.name, area: location.name }
    : { site: location.name, area: '' };
}

const PARENT_LEVELS: Record<LocationLevel, ReadonlyArray<LocationLevel | null>> = {
  REGION: [null, 'REGION'],
  SITE: [null, 'REGION'],
  AREA: ['SITE'],
};

const PARENT_RULE: Record<LocationLevel, string> = {
  REGION: 'A region can only be inside another region',
  SITE: 'A site can only be inside a region',
  AREA: 'A sub-area must be inside a site',
};

export interface StructureInput {
  level: LocationLevel;
  isActive: boolean;
  districtCode: string | null;
  holdsStock: boolean;
}

/** Throws when the location does not fit under its parent. */
export function assertStructure(
  input: StructureInput,
  parent: { level: LocationLevel; isActive: boolean } | null,
): void {
  if (!PARENT_LEVELS[input.level].includes(parent?.level ?? null)) {
    throw new AppError(400, 'INVALID_PARENT_LEVEL', PARENT_RULE[input.level]);
  }
  if (input.isActive && parent && !parent.isActive) {
    throw new AppError(409, 'PARENT_ARCHIVED', 'The parent location is archived. Reactivate it first.');
  }
  if (input.level === 'SITE' && !input.districtCode) {
    throw new AppError(400, 'DISTRICT_REQUIRED', 'A site needs a city and a district');
  }
  if (input.level !== 'SITE' && input.holdsStock) {
    throw new AppError(400, 'STOCK_NEEDS_SITE', 'Only a site can keep motorcycle stock');
  }
}

/**
 * The columns that follow from the level. City and province are copied from
 * the district so they can never disagree with it.
 */
export async function structureColumns(tx: Prisma.TransactionClient, input: StructureInput) {
  if (input.level !== 'SITE' || !input.districtCode) {
    return { level: input.level, districtCode: null, city: null, province: null, holdsStock: false };
  }
  const district = await tx.district.findUnique({
    where: { code: input.districtCode },
    select: { city: { select: { name: true, province: { select: { name: true } } } } },
  });
  if (!district) {
    throw new AppError(400, 'DISTRICT_NOT_FOUND', 'The chosen district does not exist');
  }
  return {
    level: input.level,
    districtCode: input.districtCode,
    city: district.city.name,
    province: district.city.province.name,
    holdsStock: input.holdsStock,
  };
}

/** One showroom per district. The lock makes two simultaneous saves take turns. */
export async function assertOnlyStockSiteInDistrict(
  tx: Prisma.TransactionClient,
  input: StructureInput,
  ownId?: string,
): Promise<void> {
  if (!isStockSite(input) || !input.isActive || !input.districtCode) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stock-site:${input.districtCode}`}))`;
  const other = await tx.location.findFirst({
    where: { ...STOCK_SITE_WHERE, districtCode: input.districtCode, id: { not: ownId } },
    select: { name: true, district: { select: { name: true } } },
  });
  if (other) {
    throw new AppError(
      409,
      'DISTRICT_HAS_SHOWROOM',
      `${other.district?.name ?? 'This district'} already has a showroom: ${other.name}`,
    );
  }
}

/** Motorcycles are still standing here, or this showroom still answers for some. */
export async function assertNoStock(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const units = await tx.smsUnit.count({
    where: {
      OR: [
        { physicalLocationId: id },
        { responsibleShowroomId: id, status: { not: 'PICKED_UP' } },
      ],
    },
  });
  if (units > 0) {
    throw new AppError(
      409,
      'LOCATION_HAS_STOCK',
      `${units} motorcycle${units === 1 ? ' is' : 's are'} still recorded at this showroom`,
    );
  }
}

export async function assertNoActiveChildren(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const children = await tx.location.count({
    where: { parentId: id, isActive: true, deletedAt: null },
  });
  if (children > 0) {
    throw new AppError(
      409,
      'LOCATION_HAS_ACTIVE_CHILDREN',
      `Archive the ${children} active location${children === 1 ? '' : 's'} inside it first`,
    );
  }
}

/** Throws unless an asset may be placed here: an active site or sub-area. */
export function assertHoldsAssets(location: {
  name: string;
  level: LocationLevel;
  isActive: boolean;
}): void {
  if (!location.isActive) {
    throw new AppError(409, 'LOCATION_ARCHIVED', `${location.name} is archived`);
  }
  if (location.level === 'REGION') {
    throw new AppError(
      400,
      'LOCATION_IS_REGION',
      `${location.name} is a region. Choose a site or sub-area inside it.`,
    );
  }
}

export async function assertAssetLocation(id: string): Promise<void> {
  const location = await prisma.location.findUnique({
    where: { id, deletedAt: null },
    select: { name: true, level: true, isActive: true },
  });
  if (!location) throw new AppError(404, 'LOCATION_NOT_FOUND', 'Location not found');
  assertHoldsAssets(location);
}
