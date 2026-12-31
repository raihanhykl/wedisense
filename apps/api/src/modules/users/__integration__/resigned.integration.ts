/**
 * Integration tests (real PostgreSQL): people who left stay out of the normal
 * list but can be looked up, together with the asset movements they were in.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnect, resetSmsDatabase, type SmsTestWorld } from '../../../test/integration/sms-fixtures.js';
import { prisma } from '../../../lib/prisma.js';
import { createMovement, listMovements } from '../../movements/service.js';
import { createUserSchema } from '../schema.js';
import { createUser, deleteUser, listResignedUsers, listUsers, updateUser } from '../service.js';

let world: SmsTestWorld;

beforeEach(async () => {
  world = await resetSmsDatabase();
});

afterAll(async () => {
  await disconnect();
});

const add = (name: string, employeeId: string) =>
  createUser(createUserSchema.parse({ name, employeeId }), world.centralOps.id);

describe('employees who left', () => {
  it('lists removed and resigned people, with what they still hold and their movements', async () => {
    const actorId = world.centralOps.id;
    const [removed, resigned, active] = [
      await add('Leaver Removed', '0201'),
      await add('Leaver Resigned', '0202'),
      await add('Leaver Not', '0203'),
    ];
    const asset = await prisma.asset.create({
      data: {
        assetNumber: 'TEST-LEAVER-1',
        barcodeValue: 'TEST-LEAVER-1',
        name: 'Laptop',
        location: { connect: { id: world.bekasi.id } },
        product: {
          create: {
            name: 'Laptop',
            source: 'MANUAL',
            category: { create: { name: 'Leaver test', code: 'LVT' } },
          },
        },
        createdBy: { connect: { id: actorId } },
      },
    });
    await createMovement({ movementType: 'ASSIGNMENT', assetId: asset.id, toUserId: resigned.id }, actorId);
    await createMovement({ movementType: 'ASSIGNMENT', assetId: asset.id, toUserId: removed.id }, actorId);
    await updateUser(resigned.id, { status: 'RESIGNED' }, actorId);
    await deleteUser(removed.id, actorId);

    const { data, total } = await listResignedUsers('leaver', 0, 20);
    expect(total).toBe(2);
    expect(data.map((u) => [u.name, u.assetsHeld, u.deletedAt !== null])).toEqual([
      ['Leaver Removed', 1, true],
      ['Leaver Resigned', 0, false],
    ]);
    expect(data[0]).not.toHaveProperty('passwordHash');
    expect((await listUsers({ search: 'Leaver Removed' }, 0, 20)).total).toBe(0);

    const history = async (userId: string) =>
      (await listMovements({ userId }, [world.bekasi.id])).movements.map((m) => [
        m.fromUser?.name ?? null,
        m.toUser?.name ?? null,
      ]);
    expect(await history(resigned.id)).toEqual([
      ['Leaver Resigned', 'Leaver Removed'],
      [null, 'Leaver Resigned'],
    ]);
    expect(await history(removed.id)).toEqual([['Leaver Resigned', 'Leaver Removed']]);
    expect(await history(active.id)).toEqual([]);
    // Movements outside the reader's locations stay hidden.
    expect((await listMovements({ userId: removed.id }, [])).movements).toEqual([]);
  });
});
