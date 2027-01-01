import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type { HandoverFormListFilters, PrismaTransactionClient } from './types.js';

const partySelect = {
  select: { id: true, name: true, employeeId: true, email: true },
} as const;

const listInclude = {
  itOfficer: partySelect,
  fromUser: partySelect,
  toUser: partySelect,
  acknowledgedBy: partySelect,
  createdBy: { select: { id: true, name: true } },
  fromLocation: { select: { id: true, name: true } },
  toLocation: { select: { id: true, name: true } },
  _count: { select: { items: true, movements: true } },
} as const;

const detailInclude = {
  ...listInclude,
  scanUploadedBy: { select: { id: true, name: true } },
  items: {
    orderBy: { sortOrder: 'asc' },
    include: {
      // Live asset fields alongside the frozen snapshot, so the detail page
      // can show "condition at handover: GOOD / today: DAMAGED".
      asset: { select: { id: true, assetNumber: true, name: true, status: true, condition: true } },
    },
  },
  movements: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      referenceNumber: true,
      movementType: true,
      status: true,
      createdAt: true,
      asset: { select: { id: true, assetNumber: true, name: true } },
    },
  },
} as const;

function buildWhere(filters: HandoverFormListFilters): Prisma.HandoverFormWhereInput {
  const where: Prisma.HandoverFormWhereInput = { deletedAt: null };

  if (filters.status?.length) {
    where.status = { in: filters.status };
  }
  if (filters.handoverType) {
    where.handoverType = filters.handoverType;
  }
  if (filters.dateFrom || filters.dateTo) {
    where.handoverDate = {
      ...(filters.dateFrom && { gte: filters.dateFrom }),
      ...(filters.dateTo && { lte: filters.dateTo }),
    };
  }
  if (filters.search) {
    const search = filters.search;
    where.OR = [
      { formNumber: { contains: search, mode: 'insensitive' } },
      { purpose: { contains: search, mode: 'insensitive' } },
      { fromUser: { name: { contains: search, mode: 'insensitive' } } },
      { toUser: { name: { contains: search, mode: 'insensitive' } } },
      { fromUser: { employeeId: { contains: search, mode: 'insensitive' } } },
      { toUser: { employeeId: { contains: search, mode: 'insensitive' } } },
      { items: { some: { assetNumber: { contains: search, mode: 'insensitive' } } } },
      { items: { some: { serialNumber: { contains: search, mode: 'insensitive' } } } },
    ];
  }

  return where;
}

export async function findMany(filters: HandoverFormListFilters, skip: number, take: number) {
  const where = buildWhere(filters);

  const [data, total] = await Promise.all([
    prisma.handoverForm.findMany({
      where,
      include: listInclude,
      // Letters made together share a timestamp, so the number decides.
      orderBy: [{ handoverDate: 'desc' }, { createdAt: 'desc' }, { formNumber: 'desc' }],
      skip,
      take,
    }),
    prisma.handoverForm.count({ where }),
  ]);

  return { data, total };
}

export function findById(id: string, tx?: PrismaTransactionClient) {
  return (tx ?? prisma).handoverForm.findFirst({
    where: { id, deletedAt: null },
    include: detailInclude,
  });
}

/** Minimal read used by guards that only need status/ownership, not the graph. */
export function findBareById(id: string, tx?: PrismaTransactionClient) {
  return (tx ?? prisma).handoverForm.findFirst({ where: { id, deletedAt: null } });
}

/** Keeps letters from being edited, issued or deleted until the transaction ends. */
export function lockForms(tx: PrismaTransactionClient, ids: string[]) {
  return tx.$queryRaw`SELECT id FROM handover_forms WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
}

/** Keeps assets from changing hands until the transaction ends. */
export function lockAssets(tx: PrismaTransactionClient, ids: string[]) {
  return tx.$queryRaw`SELECT id FROM assets WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
}

export function findDetailsByIds(ids: string[], tx?: PrismaTransactionClient) {
  return (tx ?? prisma).handoverForm.findMany({
    where: { id: { in: ids }, deletedAt: null },
    include: detailInclude,
  });
}

export function deleteItemsInTransaction(tx: PrismaTransactionClient, handoverFormId: string) {
  return tx.handoverFormItem.deleteMany({ where: { handoverFormId } });
}

export function createItemsInTransaction(
  tx: PrismaTransactionClient,
  items: Prisma.HandoverFormItemCreateManyInput[],
) {
  return tx.handoverFormItem.createMany({ data: items });
}

/**
 * Loads assets for the form's line items. Filters soft-deleted rows so a
 * deleted asset surfaces as "not found" rather than silently producing a
 * line item pointing at a dead record.
 */
export function findAssetsByIds(tx: PrismaTransactionClient, assetIds: string[]) {
  return tx.asset.findMany({
    where: { id: { in: assetIds }, deletedAt: null },
    select: {
      id: true,
      assetNumber: true,
      name: true,
      serialNumber: true,
      condition: true,
      status: true,
      assignedToUserId: true,
      assignedTo: { select: { name: true } },
      product: { select: { category: { select: { name: true } } } },
    },
  });
}

export function findUsersByIds(tx: PrismaTransactionClient, userIds: string[]) {
  return tx.user.findMany({
    where: { id: { in: userIds }, deletedAt: null },
    select: {
      id: true,
      name: true,
      employeeId: true,
      email: true,
      jobPosition: true,
      status: true,
    },
  });
}

export function findLocationsByIds(tx: PrismaTransactionClient, locationIds: string[]) {
  return tx.location.findMany({
    where: { id: { in: locationIds }, deletedAt: null },
    select: { id: true, name: true },
  });
}

/** Active employees, plus anyone who left but still holds assets to return. */
export function findPotentialParties() {
  return prisma.user.findMany({
    where: {
      deletedAt: null,
      OR: [{ status: 'ACTIVE' }, { assignedAssets: { some: { deletedAt: null } } }],
    },
    select: {
      id: true,
      name: true,
      employeeId: true,
      jobPosition: true,
      status: true,
      assignedAssets: {
        where: { deletedAt: null },
        orderBy: { assetNumber: 'asc' },
        select: {
          id: true,
          assetNumber: true,
          name: true,
          serialNumber: true,
          condition: true,
          product: { select: { category: { select: { name: true } } } },
        },
      },
    },
    orderBy: [{ name: 'asc' }, { employeeId: 'asc' }],
  });
}

/** Letters that still count, newest first, with the assets each one covers. */
export function findLettersForCoverage() {
  return prisma.handoverForm.findMany({
    where: { deletedAt: null, status: { not: 'CANCELLED' } },
    orderBy: [{ createdAt: 'desc' }, { formNumber: 'desc' }],
    select: {
      id: true,
      formNumber: true,
      toUserId: true,
      fromUserId: true,
      items: { where: { assetId: { not: null } }, select: { assetId: true } },
    },
  });
}

/** A movement whose letter is still a draft: that asset may not move again yet. */
export function findMovementAwaitingLetter(tx: PrismaTransactionClient, assetIds: string[]) {
  return tx.assetMovement.findFirst({
    where: { assetId: { in: assetIds }, handoverForm: { status: 'DRAFT', deletedAt: null } },
    select: {
      asset: { select: { assetNumber: true } },
      handoverForm: { select: { formNumber: true } },
    },
  });
}

/** The assets whose recorded movement this letter documents. */
export async function findMovedAssetIds(tx: PrismaTransactionClient, handoverFormId: string) {
  const movements = await tx.assetMovement.findMany({
    where: { handoverFormId },
    select: { assetId: true },
  });
  return new Set(movements.map((m) => m.assetId));
}

/**
 * A letter someone already wrote for this very handover: same people, covers
 * the asset, and made since the asset last changed hands.
 */
export async function findPreparedLetter(
  tx: PrismaTransactionClient,
  handover: Pick<Prisma.HandoverFormUncheckedCreateInput, 'handoverType'> & {
    assetId: string;
    fromUserId: string | null;
    toUserId: string | null;
  },
) {
  const { assetId, ...parties } = handover;
  const lastHandover = await tx.assetMovement.findFirst({
    where: { assetId, OR: [{ fromUserId: { not: null } }, { toUserId: { not: null } }] },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  return tx.handoverForm.findFirst({
    where: {
      ...parties,
      deletedAt: null,
      status: { not: 'CANCELLED' },
      items: { some: { assetId } },
      movements: { none: { assetId } },
      ...(lastHandover && { createdAt: { gt: lastHandover.createdAt } }),
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
}

export function countMovements(id: string, tx?: PrismaTransactionClient) {
  return (tx ?? prisma).assetMovement.count({ where: { handoverFormId: id } });
}

export function createAuditLogInTransaction(
  tx: PrismaTransactionClient,
  data: Prisma.AuditLogUncheckedCreateInput,
) {
  return tx.auditLog.create({ data });
}

export type HandoverFormDetail = NonNullable<Awaited<ReturnType<typeof findById>>>;
