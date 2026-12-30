import { prisma } from '../../lib/prisma.js';

export async function listCities() {
  return prisma.city.findMany({
    select: { code: true, name: true, province: { select: { name: true } } },
    orderBy: { name: 'asc' },
  });
}

/** Flat list for the reference sheet of the location import template. */
export async function listAllDistricts() {
  const rows = await prisma.district.findMany({
    select: { name: true, city: { select: { name: true, province: { select: { name: true } } } } },
    orderBy: { code: 'asc' },
  });
  return rows.map((d) => ({
    province: d.city.province.name,
    city: d.city.name,
    district: d.name,
  }));
}

export async function listDistricts(cityCode: string) {
  return prisma.district.findMany({
    where: { cityCode },
    select: { code: true, name: true },
    orderBy: { name: 'asc' },
  });
}
