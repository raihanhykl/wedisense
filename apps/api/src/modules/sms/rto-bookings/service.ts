/**
 * RTO bookings — hold a unit for an approved rent-to-own customer until the
 * day they collect it.
 *
 * Stored as an order of kind RTO, so locking, conflict detection, the ledger
 * and cancellation are the ones used by SPK orders. The contract itself is
 * created on handover (rto-contracts module), never here.
 */
import { SMS_PERMISSIONS } from '@wedisense/shared';
import { AppError } from '../../../middleware/error-handler.js';
import { prisma } from '../../../lib/prisma.js';
import { parsePagination, buildPaginationMeta } from '../../../utils/pagination.js';
import { assertCan, assertCanActOn, can, locationScope, type SmsAccess } from '../lib/access.js';
import { createAuditLog } from '../lib/audit.js';
import { runIdempotent } from '../lib/idempotency.js';
import { businessToday } from '../lib/ledger.js';
import { smsTransaction } from '../lib/transaction.js';
import type { SmsActor } from '../lib/types.js';
import { bookUnits, cancelLine, loadLineLocked } from '../orders/service.js';
import { validateSalesUser } from '../orders/repository.js';
import * as repo from './repository.js';
import type {
  CancelRtoBookingInput,
  ChangePlannedDateInput,
  CreateRtoBookingInput,
  ListRtoBookingsQuery,
} from './schema.js';
import type { RtoBookingRow } from './types.js';

/** Guards against a mistyped year; not a business limit. */
const MAX_PLANNED_DAYS_AHEAD = 365;

const NOT_FOUND = { code: 'SMS_RTO_BOOKING_NOT_FOUND', message: 'RTO booking not found' } as const;

export function parsePlannedDate(input: string, today: Date = businessToday()): Date {
  const invalid = (message: string) =>
    new AppError(422, 'VALIDATION_ERROR', message, [{ field: 'plannedHandoverDate' }]);

  const date = new Date(`${input}T00:00:00.000Z`);
  // The round trip rejects dates that do not exist, such as 31 February.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input) {
    throw invalid('Planned pickup date is not a valid date');
  }
  if (date < today) throw invalid('Planned pickup date cannot be in the past');

  const max = new Date(today);
  max.setUTCDate(max.getUTCDate() + MAX_PLANNED_DAYS_AHEAD);
  if (date > max) throw invalid('Planned pickup date cannot be more than one year ahead');
  return date;
}

// ── List ─────────────────────────────────────────────────────────────────────

export async function listRtoBookings(query: ListRtoBookingsQuery, access: SmsAccess) {
  if (query.showroomId) {
    assertCan(access, SMS_PERMISSIONS.STOCK_VIEW, query.showroomId);
  }
  const scope = locationScope(access, SMS_PERMISSIONS.STOCK_VIEW);
  const { skip, take, page, limit } = parsePagination(query);
  const { data, total } = await repo.findWaiting(query, scope, skip, take);
  const today = businessToday();

  const rows: RtoBookingRow[] = data.map((row) => ({
    ...row,
    customerIdNumber: can(access, SMS_PERMISSIONS.CUSTOMERS_VIEW, row.showroom.id)
      ? row.customerIdNumber
      : null,
    overdue: row.plannedHandoverDate !== null && row.plannedHandoverDate < today,
  }));
  return { data: rows, meta: buildPaginationMeta(page, limit, total) };
}

// ── Create ───────────────────────────────────────────────────────────────────

export async function createRtoBooking(
  key: string,
  input: CreateRtoBookingInput,
  access: SmsAccess,
  actor: SmsActor,
) {
  assertCan(access, SMS_PERMISSIONS.RTO_MANAGE, input.showroomId);

  if (!(await validateSalesUser(input.salesUserId))) {
    throw new AppError(422, 'SMS_SALES_USER_NOT_FOUND', 'Sales person not found or is not active', [
      { field: 'salesUserId' },
    ]);
  }

  return runIdempotent(
    {
      key,
      userId: actor.userId,
      operation: 'rto-bookings.create',
      payload: input,
      statusCode: 201,
    },
    async (tx) => {
      const plannedHandoverDate = parsePlannedDate(input.plannedHandoverDate);

      const order = await tx.smsOrder.create({
        data: {
          showroomId: input.showroomId,
          kind: 'RTO',
          salesUserId: input.salesUserId,
          customerName: input.customerName,
          customerPhone: input.customerPhone ?? null,
          customerIdNumber: input.customerIdNumber ?? null,
          notes: input.notes ?? null,
          createdByUserId: actor.userId,
        },
        select: { id: true },
      });

      await bookUnits(tx, {
        orderId: order.id,
        showroomId: input.showroomId,
        unitIds: [input.unitId],
        performedByUserId: actor.userId,
        access,
        now: new Date(),
        kind: 'RTO',
        plannedHandoverDate,
      });

      await createAuditLog(tx, {
        userId: actor.userId,
        action: 'CREATE',
        resourceType: 'SmsOrder',
        resourceId: order.id,
        newValues: {
          kind: 'RTO',
          showroomId: input.showroomId,
          unitId: input.unitId,
          plannedHandoverDate: input.plannedHandoverDate,
        },
      });

      return { bookingId: order.id };
    },
  );
}

// ── Change planned date ──────────────────────────────────────────────────────

export async function changePlannedDate(
  bookingId: string,
  input: ChangePlannedDateInput,
  access: SmsAccess,
  actor: SmsActor,
) {
  return smsTransaction(async (tx) => {
    const lineId = await repo.findBookingLineId(tx, bookingId);
    if (!lineId) throw new AppError(404, NOT_FOUND.code, NOT_FOUND.message);
    const { order, line } = await loadLineLocked(tx, bookingId, lineId);

    assertCanActOn(
      access,
      SMS_PERMISSIONS.RTO_MANAGE,
      order.showroomId,
      [order.showroomId],
      NOT_FOUND,
    );

    if (line.status !== 'BOOKED') {
      throw new AppError(
        409,
        'SMS_LINE_NOT_BOOKED',
        'This booking has already been handed over or cancelled.',
        [{ bookingId, status: line.status }],
      );
    }

    const plannedHandoverDate = parsePlannedDate(input.plannedHandoverDate);
    await tx.smsOrderLine.update({ where: { id: lineId }, data: { plannedHandoverDate } });

    await createAuditLog(tx, {
      userId: actor.userId,
      action: 'UPDATE',
      resourceType: 'SmsOrderLine',
      resourceId: lineId,
      oldValues: {
        plannedHandoverDate: line.plannedHandoverDate?.toISOString().slice(0, 10) ?? null,
      },
      newValues: { plannedHandoverDate: input.plannedHandoverDate },
    });

    return { bookingId, plannedHandoverDate };
  });
}

// ── Cancel ───────────────────────────────────────────────────────────────────

export async function cancelRtoBooking(
  bookingId: string,
  key: string,
  input: CancelRtoBookingInput,
  access: SmsAccess,
  actor: SmsActor,
) {
  // The line of a booking never changes, so it is safe to resolve it first.
  const lineId = await repo.findBookingLineId(prisma, bookingId);
  if (!lineId) throw new AppError(404, NOT_FOUND.code, NOT_FOUND.message);
  return cancelLine(bookingId, lineId, key, input, access, actor, 'RTO');
}
