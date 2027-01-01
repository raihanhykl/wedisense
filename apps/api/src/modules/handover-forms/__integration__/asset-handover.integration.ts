/**
 * Integration tests (real PostgreSQL): who may hand over what, and the letter
 * that is drafted when an asset changes hands on its edit page.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnect, resetSmsDatabase, type SmsTestWorld } from '../../../test/integration/sms-fixtures.js';
import { prisma } from '../../../lib/prisma.js';
import { bulkAssignAssets, bulkMoveAssets, listAssets, updateAsset } from '../../assets/service.js';
import { createMovementSchema } from '../../movements/schema.js';
import { createMovement } from '../../movements/service.js';
import { createHandoverFormSchema } from '../schema.js';
import {
  cancelHandoverForm,
  createHandoverForm,
  deleteHandoverForm,
  issueHandoverForms,
  updateHandoverForm,
} from '../service.js';

let world: SmsTestWorld;
let actor: string;
let productId: string;
let a: { id: string };
let b: { id: string };
let counter = 0;

const person = (name: string, employeeId: string, extra: object = {}) =>
  prisma.user.create({ data: { name, employeeId, ...extra } });

const assetFor = (userId: string | null, extra: object = {}) => {
  counter += 1;
  return prisma.asset.create({
    data: {
      assetNumber: `H-NB-${counter}`,
      barcodeValue: `H-NB-${counter}`,
      name: 'Laptop X',
      condition: 'GOOD',
      status: userId ? 'ACTIVE' : 'IDLE',
      product: { connect: { id: productId } },
      location: { connect: { id: world.jakarta.id } },
      createdBy: { connect: { id: actor } },
      ...(userId && { assignedTo: { connect: { id: userId } } }),
      ...extra,
    },
  });
};

const body = (fields: object) =>
  createHandoverFormSchema.parse({
    handoverType: 'COMPANY_TO_EMPLOYEE',
    itOfficerUserId: actor,
    ...fields,
  });
const write = (fields: object) => createHandoverForm(body(fields), actor);
const move = (fields: object) => createMovement(createMovementSchema.parse(fields), actor);
const assign = async (assetId: string, assignedToUserId: string | null, extra: object = {}) => {
  const { handoverForm } = await updateAsset(assetId, { assignedToUserId, ...extra }, actor);
  return handoverForm!;
};
const letter = (id: string) =>
  prisma.handoverForm.findUniqueOrThrow({
    where: { id },
    include: { items: true, movements: true },
  });
const LOCKED = { code: 'ASSET_AWAITING_LETTER' };

beforeEach(async () => {
  world = await resetSmsDatabase();
  actor = world.centralOps.id;
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "company_settings", "document_number_sequences", "handover_forms", "assets", "products", "asset_categories" CASCADE',
  );
  const category = await prisma.assetCategory.create({ data: { name: 'Notebook', code: 'NB' } });
  const product = await prisma.product.create({
    data: { name: 'Laptop X', categoryId: category.id, source: 'MANUAL' },
  });
  productId = product.id;
  a = await person('Ani', '0401', { jobPosition: 'Sales' });
  b = await person('Beni', '0402', { jobPosition: 'Finance' });
});

afterAll(async () => {
  await disconnect();
});

describe('who may hand over what', () => {
  it('company → employee: only assets nobody else holds', async () => {
    const [free, taken, own, lost] = [
      await assetFor(null),
      await assetFor(b.id),
      await assetFor(a.id),
      await assetFor(null, { status: 'LOST' }),
    ];
    const to = (asset: { id: string }) => write({ toUserId: a.id, items: [{ assetId: asset.id }] });
    await expect(to(taken)).rejects.toMatchObject({
      code: 'ASSET_HAS_HOLDER',
      message: expect.stringContaining('held by Beni') as string,
    });
    await expect(to(lost)).rejects.toMatchObject({ code: 'ASSET_NOT_AVAILABLE' });
    expect((await to(free))!.department).toBe('Sales');
    // Written after the fact, for what the receiver already holds.
    await expect(to(own)).resolves.toBeTruthy();
  });

  it('employee → anyone: only assets that employee holds', async () => {
    const [free, ofA, ofB] = [await assetFor(null), await assetFor(a.id), await assetFor(b.id)];
    for (const parties of [
      { handoverType: 'EMPLOYEE_TO_EMPLOYEE', fromUserId: a.id, toUserId: b.id },
      { handoverType: 'EMPLOYEE_TO_COMPANY', fromUserId: a.id },
    ]) {
      for (const asset of [free, ofB]) {
        await expect(
          write({ ...parties, items: [{ assetId: asset.id }] }),
        ).rejects.toMatchObject({ code: 'ASSET_NOT_HELD' });
      }
      await expect(write({ ...parties, items: [{ assetId: ofA.id }] })).resolves.toBeTruthy();
    }
  });

  it('checks again on edit and when issuing, and issues all or none', async () => {
    const [first, second] = [await assetFor(null), await assetFor(null)];
    const one = await write({ toUserId: a.id, items: [{ assetId: first.id }] });
    const two = await write({ toUserId: a.id, items: [{ assetId: second.id }] });
    await prisma.asset.update({ where: { id: second.id }, data: { assignedToUserId: b.id } });

    await expect(
      updateHandoverForm(two!.id, body({ toUserId: a.id, items: [{ assetId: second.id }] }), actor),
    ).rejects.toMatchObject({ code: 'ASSET_HAS_HOLDER' });
    await expect(issueHandoverForms([one!.id, two!.id], actor)).rejects.toMatchObject({
      code: 'ASSET_HAS_HOLDER',
    });
    expect((await letter(one!.id)).status).toBe('DRAFT');

    expect((await issueHandoverForms([one!.id], actor))[0]!.status).toBe('ISSUED');
    await expect(issueHandoverForms([one!.id], actor)).rejects.toMatchObject({
      code: 'HANDOVER_FORM_NOT_DRAFT',
    });
  });

  it('lists available assets only', async () => {
    const free = await assetFor(null);
    await assetFor(a.id);
    await assetFor(null, { status: 'DISPOSED' });
    const { assets } = await listAssets({ page: 1, limit: 20, available: 'true' }, [world.jakarta.id]);
    expect(assets.map((x) => x.id)).toEqual([free.id]);
  });
});

describe('changing the holder on the asset page', () => {
  it('drafts the matching letter each way, and locks the asset until it is issued', async () => {
    const asset = await assetFor(null);

    const given = await assign(asset.id, a.id, { condition: 'FAIR' });
    expect(given.status).toBe('DRAFT');
    let form = await letter(given.id);
    expect(form).toMatchObject({
      handoverType: 'COMPANY_TO_EMPLOYEE',
      fromUserId: null,
      toUserId: a.id,
      department: 'Sales',
    });
    expect(form.items.map((i) => [i.assetId, i.condition])).toEqual([[asset.id, 'FAIR']]);
    expect(form.movements.map((m) => m.movementType)).toEqual(['ASSIGNMENT']);

    await expect(assign(asset.id, b.id)).rejects.toMatchObject(LOCKED);
    await issueHandoverForms([given.id], actor);

    const passed = await assign(asset.id, b.id);
    form = await letter(passed.id);
    expect(form).toMatchObject({
      handoverType: 'EMPLOYEE_TO_EMPLOYEE',
      fromUserId: a.id,
      toUserId: b.id,
      department: 'Finance',
    });
    await issueHandoverForms([passed.id], actor);

    const returned = await assign(asset.id, null);
    form = await letter(returned.id);
    expect(form).toMatchObject({
      handoverType: 'EMPLOYEE_TO_COMPANY',
      fromUserId: b.id,
      toUserId: null,
      department: 'Finance',
    });
    expect(form.movements.map((m) => m.movementType)).toEqual(['UNASSIGNMENT']);
  });

  it('locks every kind of move, but not ordinary edits', async () => {
    const asset = await assetFor(null);
    const other = await assetFor(b.id);
    const draft = await assign(asset.id, a.id);
    const scope = [world.jakarta.id, world.bekasi.id];

    const moves = [
      { movementType: 'ASSIGNMENT', assetId: asset.id, toUserId: b.id },
      { movementType: 'UNASSIGNMENT', assetId: asset.id },
      { movementType: 'LOCATION_TRANSFER', assetId: asset.id, toLocationId: world.bekasi.id },
      { movementType: 'SWAP', assetId: other.id, swapWithAssetId: asset.id },
      { movementType: 'SEND_TO_MAINTENANCE', assetId: asset.id },
      { movementType: 'LOST', assetId: asset.id },
      { movementType: 'RESIGNATION_RETURN', userId: a.id },
    ];
    for (const fields of moves) await expect(move(fields)).rejects.toMatchObject(LOCKED);
    await expect(
      updateAsset(asset.id, { locationId: world.bekasi.id }, actor),
    ).rejects.toMatchObject(LOCKED);
    for (const result of [
      await bulkAssignAssets([asset.id], b.id, actor, scope),
      await bulkMoveAssets([asset.id], world.bekasi.id, actor, scope),
    ]) {
      expect(result.succeeded).toEqual([]);
      expect(result.failed[0]!.reason).toContain(draft.formNumber);
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.id } })).status).toBe('ACTIVE');

    // The edit page always sends the holder and location along, unchanged.
    const edited = await updateAsset(
      asset.id,
      { notes: 'sticker', assignedToUserId: a.id, locationId: world.jakarta.id },
      actor,
    );
    expect(edited.handoverForm).toBeNull();

    await issueHandoverForms([draft.id], actor);
    await expect(move(moves[6]!)).resolves.toBeTruthy();
  });

  it('lets the draft be completed, but not contradict the recorded move', async () => {
    const [asset, extra] = [await assetFor(a.id), await assetFor(a.id)];
    const { id } = await assign(asset.id, b.id);
    const parties = { handoverType: 'EMPLOYEE_TO_EMPLOYEE', fromUserId: a.id, toUserId: b.id };
    const edit = (fields: object) => updateHandoverForm(id, body(fields), actor);

    const done = await edit({
      ...parties,
      items: [{ assetId: asset.id, itemNotes: 'Unit + Charger' }, { assetId: extra.id }],
      additionalItems: [{ name: 'Mouse' }],
    });
    expect(done!.items).toHaveLength(3);

    const refused = { code: 'HANDOVER_FORM_IN_USE' };
    const items = [{ assetId: asset.id }];
    await expect(edit({ ...parties, items: [{ assetId: extra.id }] })).rejects.toMatchObject(refused);
    await expect(edit({ toUserId: b.id, items })).rejects.toMatchObject(refused);
    await expect(deleteHandoverForm(id, actor)).rejects.toMatchObject(refused);
    await expect(cancelHandoverForm(id, 'x', actor)).rejects.toMatchObject(refused);
  });

  it('uses a letter already written for this handover instead of a second one', async () => {
    const asset = await assetFor(null);
    const prepared = await write({ toUserId: a.id, items: [{ assetId: asset.id }] });
    await write({ toUserId: b.id, items: [{ assetId: asset.id }] });
    await issueHandoverForms([prepared!.id], actor);

    expect(await assign(asset.id, a.id)).toMatchObject({ id: prepared!.id, status: 'ISSUED' });
    // Already issued, so nothing to wait for; the next round needs its own letters.
    await issueHandoverForms([(await assign(asset.id, null)).id], actor);
    const again = await assign(asset.id, a.id);
    expect(again.id).not.toBe(prepared!.id);
    expect(again.status).toBe('DRAFT');
  });

  it('makes one draft when saved twice at the same moment', async () => {
    const asset = await assetFor(null);
    const results = await Promise.allSettled([
      assign(asset.id, a.id),
      assign(asset.id, a.id),
      assign(asset.id, b.id),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.handoverForm.count()).toBe(1);
    expect(await prisma.assetMovement.count({ where: { assetId: asset.id } })).toBe(1);
  });

  it('changes nothing when the receiver has left', async () => {
    const gone = await person('Gone', '0403', { status: 'RESIGNED' });
    const asset = await assetFor(null);
    await expect(assign(asset.id, gone.id)).rejects.toMatchObject({ code: 'RECEIVER_NOT_ACTIVE' });
    const after = await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(after.assignedToUserId).toBeNull();
    expect(await prisma.assetMovement.count()).toBe(0);
  });
});
