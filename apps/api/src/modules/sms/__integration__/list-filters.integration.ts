/**
 * Integration tests for search, filters and sorting on the SMS lists
 * (real PostgreSQL). Rows are written directly: only the list queries are
 * under test here.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { prisma } from '../../../lib/prisma.js';
import {
  accessTokenFor,
  createSmsTestApp,
  disconnect,
  resetSmsDatabase,
  type SmsTestWorld,
} from '../../../test/integration/sms-fixtures.js';

let world: SmsTestWorld;
let app: Express;

const VIN = (n: number) => `MHWLIST${String(n).padStart(10, '0')}`;
const units: string[] = [];

async function list<T>(path: string, params: Record<string, string>, status = 200): Promise<T[]> {
  const res = await request(app)
    .get(`/api/sms/${path}`)
    .query(params)
    .set('Authorization', `Bearer ${accessTokenFor(world.bekasiAdmin)}`)
    .expect(status);
  return (res.body as { data: T[] }).data;
}
const here = (params: Record<string, string> = {}) => ({ showroomId: world.bekasi.id, ...params });

beforeAll(async () => {
  world = await resetSmsDatabase();
  app = createSmsTestApp();

  for (let n = 1; n <= 3; n += 1) {
    const unit = await prisma.smsUnit.create({
      data: {
        vin: VIN(n),
        variantId: world.variant.id,
        status: 'AVAILABLE',
        physicalLocationId: world.bekasi.id,
        responsibleShowroomId: world.bekasi.id,
        createdByUserId: world.bekasiAdmin.id,
        wasRto: n === 2,
        receivedAt: n === 3 ? null : new Date(`2026-03-0${n}T03:00:00Z`),
      },
    });
    units.push(unit.id);
  }
}, 60_000);

afterAll(async () => {
  await disconnect();
});

const unit = (n: number) => units[n - 1] as string;

describe('SMS list filters', () => {
  it('units: Ex-RTO filter, and unknown received dates sort last both ways', async () => {
    const vins = async (params: Record<string, string>) =>
      (await list<{ vin: string }>('units', here(params))).map((u) => u.vin);

    expect(await vins({ wasRto: 'true' })).toEqual([VIN(2)]);
    expect(await vins({ wasRto: 'false' })).toEqual([VIN(1), VIN(3)]);
    expect(await vins({ sortBy: 'receivedAt', sortOrder: 'asc' })).toEqual([VIN(1), VIN(2), VIN(3)]);
    expect(await vins({ sortBy: 'receivedAt', sortOrder: 'desc' })).toEqual([VIN(2), VIN(1), VIN(3)]);
  });

  it('shipments: dispatch date range and batch sort', async () => {
    for (const [batchNumber, date] of [['B-1', '2026-03-01'], ['B-2', '2026-03-05'], ['B-3', null]] as const) {
      await prisma.smsShipment.create({
        data: {
          batchNumber,
          destinationLocationId: world.bekasi.id,
          dispatchDate: date ? new Date(date) : null,
          createdByUserId: world.bekasiAdmin.id,
        },
      });
    }
    const batches = async (params: Record<string, string>) =>
      (await list<{ batchNumber: string }>('shipments', params)).map((s) => s.batchNumber);

    expect(await batches({ dateFrom: '2026-03-01', dateTo: '2026-03-01' })).toEqual(['B-1']);
    expect(await batches({ sortBy: 'batchNumber', sortOrder: 'asc' })).toEqual(['B-1', 'B-2', 'B-3']);
    expect(await batches({ sortBy: 'dispatchDate', sortOrder: 'desc' })).toEqual(['B-2', 'B-1', 'B-3']);
  });

  it('inspections: VIN search, reason, and a WIB day range', async () => {
    // 17:30 UTC on 1 March is already 2 March in WIB.
    await prisma.smsInspection.createMany({
      data: [
        { unitId: unit(1), reason: 'OTHER', createdByUserId: world.bekasiAdmin.id, createdAt: new Date('2026-03-01T03:00:00Z') },
        { unitId: unit(2), reason: 'RTO_RETURN', createdByUserId: world.bekasiAdmin.id, createdAt: new Date('2026-03-01T17:30:00Z') },
      ],
    });
    const vins = async (params: Record<string, string>) =>
      (await list<{ unit: { vin: string } }>('inspections', here(params))).map((i) => i.unit.vin);

    expect(await vins({ search: VIN(1).toLowerCase() })).toEqual([VIN(1)]);
    expect(await vins({ reason: 'RTO_RETURN' })).toEqual([VIN(2)]);
    expect(await vins({ dateFrom: '2026-03-02', dateTo: '2026-03-02' })).toEqual([VIN(2)]);
    expect(await vins({ sortBy: 'vin', sortOrder: 'asc' })).toEqual([VIN(1), VIN(2)]);
  });

  it('orders: sales, date range and customer sort', async () => {
    const order = (spkNumber: string, customerName: string, salesUserId: string, createdAt: string) =>
      prisma.smsOrder.create({
        data: {
          kind: 'SALE',
          spkNumber,
          customerName,
          salesUserId,
          showroomId: world.bekasi.id,
          createdByUserId: world.bekasiAdmin.id,
          createdAt: new Date(createdAt),
        },
      });
    await order('SPK-1', 'Zaki', world.bekasiAdmin.id, '2026-03-01T03:00:00Z');
    await order('SPK-2', 'Andi', world.centralOps.id, '2026-03-04T03:00:00Z');
    const spk = async (params: Record<string, string>) =>
      (await list<{ spkNumber: string }>('orders', here({ status: 'all', ...params }))).map(
        (o) => o.spkNumber,
      );

    expect(await spk({})).toEqual(['SPK-2', 'SPK-1']);
    expect(await spk({ salesUserId: world.bekasiAdmin.id })).toEqual(['SPK-1']);
    expect(await spk({ dateTo: '2026-03-01' })).toEqual(['SPK-1']);
    expect(await spk({ sortBy: 'customerName', sortOrder: 'asc' })).toEqual(['SPK-2', 'SPK-1']);
  });

  it('RTO bookings: overdue, pickup range, sales and customer sort', async () => {
    const booking = (customerName: string, unitId: string, planned: string, salesUserId: string) =>
      prisma.smsOrder.create({
        data: {
          kind: 'RTO',
          customerName,
          salesUserId,
          showroomId: world.bekasi.id,
          createdByUserId: world.bekasiAdmin.id,
          lines: {
            create: {
              unitId,
              status: 'BOOKED',
              bookedAt: new Date('2026-01-05T03:00:00Z'),
              plannedHandoverDate: new Date(planned),
            },
          },
        },
      });
    await booking('Zaki', unit(1), '2026-01-10', world.bekasiAdmin.id);
    await booking('Andi', unit(2), '2099-01-10', world.centralOps.id);
    const names = async (params: Record<string, string>) =>
      (await list<{ customerName: string }>('rto-bookings', here(params))).map((b) => b.customerName);

    expect(await names({})).toEqual(['Zaki', 'Andi']);
    expect(await names({ overdue: 'true' })).toEqual(['Zaki']);
    expect(await names({ dateFrom: '2099-01-10', dateTo: '2099-01-10' })).toEqual(['Andi']);
    // Both conditions apply to the same column and must not replace each other.
    expect(await names({ overdue: 'true', dateFrom: '2099-01-01' })).toEqual([]);
    expect(await names({ salesUserId: world.centralOps.id })).toEqual(['Andi']);
    expect(await names({ sortBy: 'customerName', sortOrder: 'asc' })).toEqual(['Andi', 'Zaki']);
  });

  it('RTO contracts: start date range, sales and contract number sort', async () => {
    const contract = (contractNumber: string, unitId: string, start: string, salesUserId: string) =>
      prisma.smsRtoContract.create({
        data: {
          contractNumber,
          unitId,
          salesUserId,
          customerName: 'Joko',
          originShowroomId: world.bekasi.id,
          createdByUserId: world.bekasiAdmin.id,
          startDate: new Date(start),
        },
      });
    await contract('RTO-2', unit(1), '2026-03-01', world.bekasiAdmin.id);
    await contract('RTO-1', unit(2), '2026-03-09', world.centralOps.id);
    const numbers = async (params: Record<string, string>) =>
      (await list<{ contractNumber: string }>('rto-contracts', here(params))).map(
        (c) => c.contractNumber,
      );

    expect(await numbers({ dateFrom: '2026-03-02' })).toEqual(['RTO-1']);
    expect(await numbers({ salesUserId: world.bekasiAdmin.id })).toEqual(['RTO-2']);
    expect(await numbers({ sortBy: 'contractNumber', sortOrder: 'asc' })).toEqual(['RTO-1', 'RTO-2']);
    expect(await numbers({ sortBy: 'startDate', sortOrder: 'asc' })).toEqual(['RTO-2', 'RTO-1']);
  });

  it('show units: search by VIN or event, date range and return-date sort', async () => {
    const loan = (unitId: string, eventName: string, out: string, back: string) =>
      prisma.smsShowLoan.create({
        data: {
          unitId,
          showroomId: world.bekasi.id,
          eventName,
          eventLocation: 'JCC',
          picUserId: world.bekasiAdmin.id,
          dispatchedAt: new Date(out),
          expectedReturnDate: new Date(back),
          createdByUserId: world.bekasiAdmin.id,
        },
      });
    await loan(unit(1), 'IIMS', '2026-03-01T03:00:00Z', '2026-03-20');
    await loan(unit(2), 'PRJ', '2026-03-05T03:00:00Z', '2026-03-10');
    const events = async (params: Record<string, string>) =>
      (await list<{ eventName: string }>('show-loans', here(params))).map((l) => l.eventName);

    expect(await events({ search: 'iims' })).toEqual(['IIMS']);
    expect(await events({ search: VIN(2) })).toEqual(['PRJ']);
    // The search must narrow the status filter, not replace it.
    expect(await events({ search: 'iims', status: 'returned' })).toEqual([]);
    expect(await events({ dateFrom: '2026-03-02' })).toEqual(['PRJ']);
    expect(await events({ sortBy: 'expectedReturnDate', sortOrder: 'asc' })).toEqual(['PRJ', 'IIMS']);
  });

  it('returns: search, date range, and closed requests stay within the showroom', async () => {
    const ret = (requestNumber: string, unitId: string, from: string, to: string, at: string, closed = false) =>
      prisma.smsReturnRequest.create({
        data: {
          requestNumber,
          unitId,
          fromShowroomId: from,
          toShowroomId: to,
          reason: 'Moved city',
          requestedByUserId: world.bekasiAdmin.id,
          requestedAt: new Date(at),
          ...(closed ? { decision: 'REJECTED' as const } : {}),
        },
      });
    await ret('RET-1', unit(1), world.bekasi.id, world.jakarta.id, '2026-03-01T03:00:00Z');
    await ret('RET-2', unit(2), world.jakarta.id, world.bekasi.id, '2026-03-05T03:00:00Z', true);
    // Neither side is Bekasi.
    await ret('RET-3', unit(3), world.jakarta.id, world.factory.id, '2026-03-06T03:00:00Z', true);
    const numbers = async (params: Record<string, string>) =>
      (await list<{ requestNumber: string }>('return-requests', params)).map((r) => r.requestNumber);

    expect(await numbers(here({ status: 'closed' }))).toEqual(['RET-2']);
    expect(await numbers({ status: 'closed' })).toEqual(['RET-2']);
    expect(await numbers(here({ search: VIN(1) }))).toEqual(['RET-1']);
    expect(await numbers(here({ search: 'ret-' }))).toEqual(['RET-2', 'RET-1']);
    expect(await numbers(here({ dateTo: '2026-03-01' }))).toEqual(['RET-1']);
    expect(await numbers(here({ sortBy: 'requestNumber', sortOrder: 'asc' }))).toEqual(['RET-1', 'RET-2']);
  });

  it('rejects an impossible date and an unknown sort column', async () => {
    await list('orders', here({ dateFrom: '2026-02-31' }), 422);
    await list('orders', here({ sortBy: 'customerPhone' }), 422);
  });
});
