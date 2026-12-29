import type { Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import { businessToday } from '../lib/ledger.js';
import { dateColumnRange } from '../lib/list-query.js';
import type { PrismaTransactionClient } from '../lib/types.js';
import type { ListRtoBookingsQuery } from './schema.js';
import type { RtoBookingRow } from './types.js';

/**
 * Bookings still waiting for pickup, earliest planned date first by default.
 * Bookings without a date come first in either direction: they need one.
 */
export async function findWaiting(
  query: ListRtoBookingsQuery,
  scope: 'ALL' | string[],
  skip: number,
  take: number,
): Promise<{ data: Array<Omit<RtoBookingRow, 'overdue'>>; total: number }> {
  const order: Prisma.SmsOrderWhereInput = { kind: 'RTO' };
  if (query.showroomId) order.showroomId = query.showroomId;
  else if (scope !== 'ALL') order.showroomId = { in: scope };

  if (query.salesUserId) order.salesUserId = query.salesUserId;

  const where: Prisma.SmsOrderLineWhereInput = {
    status: 'BOOKED',
    order,
    AND: [
      { plannedHandoverDate: dateColumnRange(query.dateFrom, query.dateTo) },
      query.overdue ? { plannedHandoverDate: { lt: businessToday() } } : {},
    ],
  };
  if (query.search) {
    where.OR = [
      { order: { customerName: { contains: query.search, mode: 'insensitive' } } },
      { unit: { vin: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const [lines, total] = await Promise.all([
    prisma.smsOrderLine.findMany({
      where,
      orderBy: [
        query.sortBy === 'customerName'
          ? { order: { customerName: query.sortOrder } }
          : { plannedHandoverDate: { sort: query.sortOrder, nulls: 'first' } },
        { bookedAt: 'asc' },
        { id: 'asc' },
      ],
      skip,
      take,
      select: {
        bookedAt: true,
        plannedHandoverDate: true,
        unit: {
          select: {
            id: true,
            vin: true,
            variant: {
              select: {
                id: true,
                name: true,
                color: true,
                model: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
        order: {
          select: {
            id: true,
            showroom: { select: { id: true, code: true, name: true } },
            sales: { select: { id: true, name: true } },
            createdBy: { select: { id: true, name: true } },
            customerName: true,
            customerPhone: true,
            customerIdNumber: true,
            notes: true,
            isOpeningBalance: true,
          },
        },
      },
    }),
    prisma.smsOrderLine.count({ where }),
  ]);

  return {
    data: lines.map(({ order: o, ...line }) => ({ ...o, ...line })),
    total,
  };
}

/** The single line of an RTO booking. Null for an SPK order or an unknown id. */
export async function findBookingLineId(
  tx: PrismaTransactionClient,
  bookingId: string,
): Promise<string | null> {
  const line = await tx.smsOrderLine.findFirst({
    where: { orderId: bookingId, order: { kind: 'RTO' } },
    select: { id: true },
  });
  return line?.id ?? null;
}
