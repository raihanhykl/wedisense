/**
 * Integration tests for RTO bookings (real PostgreSQL). Scenario ids R01–R13
 * refer to docs/specs/sms-rto-orders.md.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { prisma } from '../../../lib/prisma.js';
import type { DashboardSummary, DashboardTasks } from '../dashboard/types.js';
import type { RtoBookingRow } from '../rto-bookings/types.js';
import type { BookingConflictDetail } from '../orders/types.js';
import {
  accessTokenFor,
  createSmsTestApp,
  disconnect,
  nextVin,
  resetSmsDatabase,
  type SmsTestWorld,
} from '../../../test/integration/sms-fixtures.js';

let world: SmsTestWorld;
let app: Express;

beforeEach(async () => {
  world = await resetSmsDatabase();
  app = createSmsTestApp();
});

afterAll(async () => {
  await disconnect();
});

// ── Helpers ────────────────────────────────────────────────────────────────

interface HttpResult {
  body: unknown;
}
const dataOf = <T>(res: HttpResult): T => (res.body as { data: T }).data;
const errorOf = (res: HttpResult) =>
  (res.body as { error: { code: string; message: string; details?: unknown[] } }).error;

const auth = (user: { id: string }) => `Bearer ${accessTokenFor(user)}`;
const get = (path: string, user = world.bekasiAdmin) =>
  request(app).get(path).set('Authorization', auth(user));
const post = (path: string, body: object, user = world.bekasiAdmin, key = randomUUID()) =>
  request(app).post(path).set('Authorization', auth(user)).set('Idempotency-Key', key).send(body);
const put = (path: string, body: object, user = world.bekasiAdmin, key = randomUUID()) =>
  request(app).put(path).set('Authorization', auth(user)).set('Idempotency-Key', key).send(body);

/** WIB calendar day, `offset` days from now. */
const day = (offset = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

async function openingUnit(state = 'AVAILABLE', extra: Record<string, unknown> = {}): Promise<string> {
  const vin = nextVin();
  await post('/api/sms/opening-balance/confirm', {
    balanceDate: '2026-11-01',
    rows: [{ row: 1, vin, variantId: world.variant.id, showroomId: world.bekasi.id, state, ...extra }],
  }).expect(201);
  return (await prisma.smsUnit.findUniqueOrThrow({ where: { vin } })).id;
}

const bookingBody = (unitId: string, extra: Record<string, unknown> = {}) => ({
  showroomId: world.bekasi.id,
  unitId,
  salesUserId: world.bekasiAdmin.id,
  customerName: 'Joko',
  customerPhone: '0812',
  customerIdNumber: '3175000000000001',
  plannedHandoverDate: day(5),
  ...extra,
});

async function bookRto(unitId: string, extra: Record<string, unknown> = {}): Promise<string> {
  const res = await post('/api/sms/rto-bookings', bookingBody(unitId, extra)).expect(201);
  return dataOf<{ bookingId: string }>(res).bookingId;
}

const spkBody = (unitId: string, spkNumber: string) => ({
  showroomId: world.bekasi.id,
  spkNumber,
  salesUserId: world.bekasiAdmin.id,
  customerName: 'Andi',
  unitIds: [unitId],
});

const handOver = (unitId: string, contractNumber: string, extra: Record<string, unknown> = {}) =>
  post('/api/sms/rto-contracts', {
    unitId,
    contractNumber,
    vinConfirmed: true,
    salesUserId: world.bekasiAdmin.id,
    startDate: day(),
    ...extra,
  });

const waiting = async (search = '') =>
  dataOf<RtoBookingRow[]>(
    await get(`/api/sms/rto-bookings?showroomId=${world.bekasi.id}&search=${search}`).expect(200),
  );
const contracts = async (status: string) =>
  dataOf<Array<{ contractNumber: string }>>(
    await get(`/api/sms/rto-contracts?showroomId=${world.bekasi.id}&status=${status}`).expect(200),
  ).map((c) => c.contractNumber);
const totals = async () =>
  dataOf<DashboardSummary>(
    await get(`/api/sms/dashboard/summary?showroomId=${world.bekasi.id}`).expect(200),
  ).totals;
const tasks = async () =>
  dataOf<DashboardTasks>(
    await get(`/api/sms/dashboard/tasks?showroomId=${world.bekasi.id}`).expect(200),
  );
const unitStatus = async (id: string) =>
  (await prisma.smsUnit.findUniqueOrThrow({ where: { id } })).status;

// ── Booking to handover ────────────────────────────────────────────────────

describe('RTO booking to handover', () => {
  it('R01 holds the unit without an SPK or a contract', async () => {
    const unitId = await openingUnit();
    const bookingId = await bookRto(unitId);

    expect(await totals()).toMatchObject({ physical: 1, ready: 0, booked: 1 });
    expect(await prisma.smsRtoContract.count()).toBe(0);
    expect(await prisma.smsOrder.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({
      kind: 'RTO',
      spkNumber: null,
    });
    expect(await waiting()).toMatchObject([
      { id: bookingId, customerName: 'Joko', overdue: false, unit: { id: unitId } },
    ]);
    // The SPK screens never show it.
    const orders = await get(`/api/sms/orders?showroomId=${world.bekasi.id}&status=all`).expect(200);
    expect(dataOf<unknown[]>(orders)).toHaveLength(0);
    await get(`/api/sms/orders/${bookingId}`).expect(404);
    expect(await prisma.auditLog.count({ where: { resourceId: bookingId, action: 'CREATE' } })).toBe(1);
  });

  it('R03 creates the contract from the booking on handover day', async () => {
    const unitId = await openingUnit();
    await bookRto(unitId);
    await handOver(unitId, 'RTO-1').expect(201);

    expect(await prisma.smsRtoContract.findUniqueOrThrow({ where: { contractNumber: 'RTO-1' } })).toMatchObject({
      customerName: 'Joko',
      customerPhone: '0812',
      customerIdNumber: '3175000000000001',
      salesUserId: world.bekasiAdmin.id,
    });
    expect(await totals()).toMatchObject({ physical: 0, ready: 0, booked: 0 });
    expect(await waiting()).toHaveLength(0);
    expect(await contracts('active')).toEqual(['RTO-1']);

    // Back at the showroom but not closed: it leaves "active".
    const contract = await prisma.smsRtoContract.findFirstOrThrow();
    await put(`/api/sms/rto-contracts/${contract.id}/return`, {
      returnKind: 'RETURNED_BY_CUSTOMER',
      condition: 'GOOD',
    }).expect(200);
    expect(await contracts('active')).toEqual([]);
    expect(await contracts('returned_open')).toEqual(['RTO-1']);
  });

  it('R04 refuses a used contract number and keeps the booking', async () => {
    const first = await openingUnit();
    const second = await openingUnit();
    await handOver(first, 'RTO-1', { customerName: 'Tono' }).expect(201);
    await bookRto(second);
    const res = await handOver(second, 'rto-1').expect(409);
    expect(errorOf(res).code).toBe('SMS_CONTRACT_NUMBER_EXISTS');
    expect(await unitStatus(second)).toBe('BOOKED');
    expect(await waiting()).toHaveLength(1);
  });

  it('refuses a blank contract number and an unconfirmed VIN', async () => {
    const unitId = await openingUnit();
    await bookRto(unitId);
    expect((await handOver(unitId, '   ')).status).toBeGreaterThanOrEqual(400);
    expect((await handOver(unitId, 'RTO-1', { vinConfirmed: false })).status).toBeGreaterThanOrEqual(400);
    expect(await unitStatus(unitId)).toBe('BOOKED');
  });

  it('R09 still allows a direct handover of a ready unit', async () => {
    const unitId = await openingUnit();
    await handOver(unitId, 'RTO-1', { customerName: 'Tono' }).expect(201);
    expect(await unitStatus(unitId)).toBe('ACTIVE_RTO');
  });

  it('R10 keeps a backdated handover time on both records', async () => {
    const unitId = await openingUnit('RTO_BOOKED', { customerName: 'Joko' });
    const handoverAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await handOver(unitId, 'RTO-1', { handoverAt, startDate: day(-2) }).expect(201);
    const contract = await prisma.smsRtoContract.findFirstOrThrow();
    const line = await prisma.smsOrderLine.findFirstOrThrow({ where: { unitId } });
    expect(contract.handoverAt?.toISOString()).toBe(handoverAt);
    expect(line.rtoHandoverAt?.toISOString()).toBe(handoverAt);
  });

  it('R11 hands over a booking imported with the opening balance', async () => {
    const unitId = await openingUnit('RTO_BOOKED', { customerName: 'Joko' });
    expect(await unitStatus(unitId)).toBe('BOOKED');
    expect((await waiting())[0]).toMatchObject({ isOpeningBalance: true, plannedHandoverDate: null });
    // No date set: listed as due so it cannot hold the unit unnoticed.
    expect((await tasks()).rtoPickupsDue.total).toBe(1);
    await handOver(unitId, 'RTO-1').expect(201);
    expect(await unitStatus(unitId)).toBe('ACTIVE_RTO');
  });
});

// ── Conflicts ──────────────────────────────────────────────────────────────

describe('SPK and RTO compete for the same unit', () => {
  it('R02 lets exactly one of two simultaneous bookings win', async () => {
    for (let round = 0; round < 5; round += 1) {
      const unitId = await openingUnit();
      const spare = await openingUnit();
      const [spk, rto] = await Promise.all([
        post('/api/sms/orders', spkBody(unitId, `SPK-${round}`)),
        post('/api/sms/rto-bookings', bookingBody(unitId)),
      ]);
      expect([spk.status, rto.status].sort()).toEqual([201, 409]);

      const loser = errorOf(spk.status === 409 ? spk : rto);
      expect(loser.code).toBe('SMS_BOOKING_CONFLICT');
      const [conflict] = loser.details as BookingConflictDetail[];
      expect(conflict?.currentHolder?.kind).toBe(spk.status === 409 ? 'RTO' : 'SALE');
      expect(conflict?.alternatives.map((a) => a.id)).toContain(spare);
      expect(await prisma.smsOrderLine.count({ where: { unitId } })).toBe(1);
      // The losing order header must not survive either.
      expect(await prisma.smsOrder.count({ where: { lines: { none: {} } } })).toBe(0);
    }
  });

  it('R08 refuses an RTO handover of a unit booked under an SPK', async () => {
    const unitId = await openingUnit();
    await post('/api/sms/orders', spkBody(unitId, 'SPK-1')).expect(201);
    const res = await handOver(unitId, 'RTO-1', { customerName: 'Joko' }).expect(409);
    expect(errorOf(res).code).toBe('SMS_UNIT_BOOKED_FOR_SALE');
    const card = await get(`/api/sms/units/${unitId}`).expect(200);
    expect(dataOf<{ availableActions: string[] }>(card).availableActions).not.toContain('HANDOVER_RTO');
    expect(await unitStatus(unitId)).toBe('BOOKED');
  });

  it('R07 refuses every sale step on an RTO booking', async () => {
    const unitId = await openingUnit();
    const other = await openingUnit();
    const bookingId = await bookRto(unitId);
    const line = await prisma.smsOrderLine.findFirstOrThrow({ where: { orderId: bookingId } });
    const base = `/api/sms/orders/${bookingId}`;

    const attempts = [
      await put(`${base}/record-sale`, { lineIds: [line.id] }),
      await post(`${base}/lines`, { unitIds: [other] }),
      await put(`${base}/lines/${line.id}/confirm-pickup`, { receiverName: 'Joko', vinConfirmed: true }),
      await put(`${base}/lines/${line.id}/cancel`, { reason: 'Wrong screen' }),
      await put(`${base}/lines/${line.id}/follow-up`, { nextFollowUpDate: day(3) }),
      await put(`${base}/lines/${line.id}/sale-return`, { reason: 'Wrong screen', condition: 'GOOD' }),
    ];
    for (const res of attempts) {
      expect(res.status).toBe(409);
      expect(errorOf(res).code).toBe('SMS_ORDER_KIND_MISMATCH');
    }
    expect(await unitStatus(unitId)).toBe('BOOKED');
    expect(await unitStatus(other)).toBe('AVAILABLE');
  });
});

// ── Cancel and planned date ────────────────────────────────────────────────

describe('managing a booking', () => {
  it('R05 cancels with a reason and frees the unit', async () => {
    const unitId = await openingUnit();
    const bookingId = await bookRto(unitId);
    expect((await put(`/api/sms/rto-bookings/${bookingId}/cancel`, {})).status).toBeGreaterThanOrEqual(400);
    await put(`/api/sms/rto-bookings/${bookingId}/cancel`, { reason: 'Customer withdrew' }).expect(200);

    expect(await totals()).toMatchObject({ physical: 1, ready: 1, booked: 0 });
    expect(await waiting()).toHaveLength(0);
    expect(await prisma.smsRtoContract.count()).toBe(0);
    await bookRto(unitId); // free to be booked again
  });

  it('cancelling an SPK order through the RTO endpoint is not possible', async () => {
    const unitId = await openingUnit();
    const res = await post('/api/sms/orders', spkBody(unitId, 'SPK-1')).expect(201);
    const { orderId } = dataOf<{ orderId: string }>(res);
    await put(`/api/sms/rto-bookings/${orderId}/cancel`, { reason: 'Wrong screen' }).expect(404);
    expect(await unitStatus(unitId)).toBe('BOOKED');
  });

  it('R06 lists due pickups until the date is moved', async () => {
    const future = await bookRto(await openingUnit());
    const dueToday = await bookRto(await openingUnit(), { plannedHandoverDate: day() });
    const late = await bookRto(await openingUnit());
    await prisma.smsOrderLine.updateMany({
      where: { orderId: late },
      data: { plannedHandoverDate: new Date(`${day(-2)}T00:00:00.000Z`) },
    });

    const due = (await tasks()).rtoPickupsDue;
    expect(due.data.map((t) => [t.bookingId, t.daysOverdue])).toEqual([[late, 2], [dueToday, 0]]);
    expect((await waiting()).map((b) => [b.id, b.overdue])).toEqual([
      [late, true],
      [dueToday, false],
      [future, false],
    ]);

    await put(`/api/sms/rto-bookings/${late}/planned-date`, { plannedHandoverDate: day(10) }).expect(200);
    expect((await tasks()).rtoPickupsDue.data.map((t) => t.bookingId)).toEqual([dueToday]);
  });

  it('never applies the 3-day sale reminder to an RTO booking', async () => {
    const bookingId = await bookRto(await openingUnit());
    expect(await prisma.smsOrderLine.findFirstOrThrow({ where: { orderId: bookingId } })).toMatchObject({
      followUpAt: null,
    });
    expect((await tasks()).staleBookings.total).toBe(0);
  });

  it('rejects impossible planned dates', async () => {
    const unitId = await openingUnit();
    for (const plannedHandoverDate of [day(-1), day(366), '2027-02-31']) {
      const res = await post('/api/sms/rto-bookings', bookingBody(unitId, { plannedHandoverDate }));
      expect(res.status).toBe(422);
    }
    expect(await unitStatus(unitId)).toBe('AVAILABLE');
  });

  it('replays a repeated submit instead of booking twice', async () => {
    const unitId = await openingUnit();
    const key = randomUUID();
    const body = bookingBody(unitId);
    const first = await post('/api/sms/rto-bookings', body, world.bekasiAdmin, key).expect(201);
    const second = await post('/api/sms/rto-bookings', body, world.bekasiAdmin, key).expect(201);
    expect(second.body).toEqual(first.body);
    expect(await prisma.smsOrder.count()).toBe(1);
  });
});

// ── Location scope and regression ──────────────────────────────────────────

describe('access', () => {
  it('R12 keeps other showrooms out', async () => {
    const unitId = await openingUnit();
    const outsider = world.jakartaAdmin;
    expect((await post('/api/sms/rto-bookings', bookingBody(unitId), outsider)).status).toBe(403);
    // Naming their own showroom does not reach a unit in Bekasi either.
    const own = await post(
      '/api/sms/rto-bookings',
      bookingBody(unitId, { showroomId: world.jakarta.id }),
      outsider,
    );
    expect(own.status).toBe(409);
    expect((errorOf(own).details as BookingConflictDetail[])[0]?.reason).toBe('NOT_FOUND');

    const bookingId = await bookRto(unitId);
    await put(`/api/sms/rto-bookings/${bookingId}/cancel`, { reason: 'Not mine' }, outsider).expect(404);
    await put(`/api/sms/rto-bookings/${bookingId}/planned-date`, { plannedHandoverDate: day(1) }, outsider).expect(404);
    const res = await post(
      '/api/sms/rto-contracts',
      { unitId, contractNumber: 'RTO-1', vinConfirmed: true, salesUserId: outsider.id, startDate: day() },
      outsider,
    );
    expect([403, 404]).toContain(res.status);
    expect(dataOf<unknown[]>(await get('/api/sms/rto-bookings', outsider).expect(200))).toHaveLength(0);
    expect(await unitStatus(unitId)).toBe('BOOKED');
  });
});

describe('SPK orders', () => {
  it('R13 keep working for rows created before the kind column', async () => {
    const unitId = await openingUnit();
    // Same shape as a pre-migration row: kind comes from the column default.
    const order = await prisma.smsOrder.create({
      data: {
        showroomId: world.bekasi.id,
        spkNumber: 'SPK-OLD',
        customerName: 'Andi',
        createdByUserId: world.bekasiAdmin.id,
      },
    });
    await post(`/api/sms/orders/${order.id}/lines`, { unitIds: [unitId] }).expect(200);
    const line = await prisma.smsOrderLine.findFirstOrThrow({ where: { orderId: order.id } });
    await put(`/api/sms/orders/${order.id}/record-sale`, { lineIds: [line.id] }).expect(200);
    await put(`/api/sms/orders/${order.id}/lines/${line.id}/confirm-pickup`, {
      receiverName: 'Andi',
      vinConfirmed: true,
    }).expect(200);
    expect(await unitStatus(unitId)).toBe('PICKED_UP');
  });
});
