/**
 * Integration tests (real PostgreSQL): an employee's job position is stored,
 * searchable and optional, for single and bulk creation and for edits.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnect, resetSmsDatabase, type SmsTestWorld } from '../../../test/integration/sms-fixtures.js';
import { bulkCreateUsersSchema, createUserSchema, updateUserSchema } from '../schema.js';
import { bulkCreateUsers, createUser, getUser, listUsers, updateUser } from '../service.js';

let world: SmsTestWorld;

beforeEach(async () => {
  world = await resetSmsDatabase();
});

afterAll(async () => {
  await disconnect();
});

describe('job position', () => {
  it('is saved on create, changed on edit, and kept by an edit that does not mention it', async () => {
    const actorId = world.centralOps.id;
    const created = await createUser(
      createUserSchema.parse({ name: 'Test One', employeeId: '0101A', jobPosition: ' Sales Admin ' }),
      actorId,
    );
    expect(created).toMatchObject({ employeeId: '0101A', jobPosition: 'Sales Admin', hasAccount: false });

    await updateUser(created.id, updateUserSchema.parse({ jobPosition: 'Sales Manager' }), actorId);
    await updateUser(created.id, updateUserSchema.parse({ name: 'Test Uno' }), actorId);
    expect(await getUser(created.id)).toMatchObject({ name: 'Test Uno', jobPosition: 'Sales Manager' });

    await updateUser(created.id, updateUserSchema.parse({ jobPosition: '' }), actorId);
    expect((await getUser(created.id)).jobPosition).toBeNull();
  });

  it('is optional per row in bulk creation and found by the search', async () => {
    await bulkCreateUsers(
      bulkCreateUsersSchema.parse({
        users: [
          { name: 'Test Two', employeeId: '0102', jobPosition: 'Quality Control' },
          { name: 'Test Three', employeeId: '0103' },
        ],
      }),
      world.centralOps.id,
    );
    const { data } = await listUsers({ search: 'quality' }, 0, 20);
    expect(data.map((u) => [u.name, u.jobPosition])).toEqual([['Test Two', 'Quality Control']]);
  });
});
