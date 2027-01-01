/**
 * Integration tests (real PostgreSQL): handover letters — numbering, bulk
 * creation, additional items, default signatories, and downloads.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnect, resetSmsDatabase, type SmsTestWorld } from '../../../test/integration/sms-fixtures.js';
import { prisma } from '../../../lib/prisma.js';
import { getCompanySetting, updateCompanySetting } from '../../settings/service.js';
import { bulkCreateHandoverFormSchema, createHandoverFormSchema } from '../schema.js';
import {
  assertFormCoversAsset,
  bulkCreateHandoverForms,
  cancelHandoverForm,
  createHandoverForm,
  downloadHandoverForms,
  generateHandoverFormPdf,
  getSignatoryDefaults,
  listCandidates,
  updateHandoverForm,
} from '../service.js';

let world: SmsTestWorld;
let actor: string;
let productId: string;
let counter = 0;

const person = (name: string, employeeId: string, extra: object = {}) =>
  prisma.user.create({ data: { name, employeeId, ...extra } });

const assetFor = (userId: string | null, name = 'Laptop X - Unit 2') => {
  counter += 1;
  return prisma.asset.create({
    data: {
      assetNumber: `T-NB-${counter}`,
      barcodeValue: `T-NB-${counter}`,
      name,
      serialNumber: `SN-${counter}`,
      condition: 'GOOD',
      status: userId ? 'ACTIVE' : 'IDLE',
      product: { connect: { id: productId } },
      location: { connect: { id: world.jakarta.id } },
      createdBy: { connect: { id: actor } },
      ...(userId && { assignedTo: { connect: { id: userId } } }),
    },
  });
};

const single = (body: object) =>
  createHandoverForm(
    createHandoverFormSchema.parse({
      handoverType: 'COMPANY_TO_EMPLOYEE',
      itOfficerUserId: actor,
      ...body,
    }),
    actor,
  );
const bulk = (recipients: object[]) =>
  bulkCreateHandoverForms(
    bulkCreateHandoverFormSchema.parse({ itOfficerUserId: actor, recipients }),
    actor,
  );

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
});

afterAll(async () => {
  await disconnect();
});

const year = new Date(Date.now() + 7 * 3_600_000).getUTCFullYear();
const numberOf = (form: { formNumber: string } | null) => form?.formNumber.split('/')[0];

describe('creating letters', () => {
  it('records assets and additional items, dated and numbered today', async () => {
    const budi = await person('Budi', '0101', { jobPosition: 'Sales' });
    const laptop = await assetFor(budi.id);
    const form = await single({
      toUserId: budi.id,
      department: 'Marketing',
      items: [{ assetId: laptop.id, itemNotes: 'Unit + Charger' }],
      additionalItems: [{ name: 'Mouse', specification: 'Logitech' }, { name: 'Tas Laptop' }],
    });
    expect(form!.formNumber).toMatch(new RegExp(`^001/SPI/WNET/[IVX]+/${year}$`));
    expect(form!.department).toBe('Marketing');
    expect(form!.items.map((i) => [i.assetNumber, i.itemType, i.assetName, i.condition])).toEqual([
      [laptop.assetNumber, 'Notebook', 'Laptop X - Unit 2', 'GOOD'],
      [null, 'Mouse', 'Logitech', 'GOOD'],
      [null, 'Tas Laptop', '', 'GOOD'],
    ]);
  });

  it('never repeats or skips a number when letters are made at the same time', async () => {
    const people = await Promise.all(
      Array.from({ length: 12 }, (_, i) => person(`P${i}`, `02${i}`)),
    );
    const mouse = [{ name: 'Mouse' }];
    const results = await Promise.all([
      bulk(people.slice(0, 5).map((p) => ({ toUserId: p.id, additionalItems: mouse }))),
      ...people.slice(5).map((p) => single({ toUserId: p.id, additionalItems: mouse })),
    ]);
    const numbers = results.flat().map((f) => Number(numberOf(f)));
    expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it('refuses a receiver who has left', async () => {
    const gone = await person('Gone', '0301', { status: 'RESIGNED' });
    await expect(
      single({ toUserId: gone.id, additionalItems: [{ name: 'Mouse' }] }),
    ).rejects.toMatchObject({ code: 'RECEIVER_NOT_ACTIVE' });
  });

  it('keeps number, date and unmentioned fields when a draft is edited', async () => {
    const budi = await person('Budi', '0101');
    const form = await single({
      toUserId: budi.id,
      notes: 'old note',
      additionalItems: [{ name: 'Mouse' }],
    });
    const edited = await updateHandoverForm(
      form!.id,
      createHandoverFormSchema.parse({
        handoverType: 'COMPANY_TO_EMPLOYEE',
        itOfficerUserId: actor,
        toUserId: budi.id,
        additionalItems: [{ name: 'Charger' }],
      }),
      actor,
    );
    expect(edited).toMatchObject({
      formNumber: form!.formNumber,
      handoverDate: form!.handoverDate,
      notes: 'old note',
    });
    expect(edited!.items.map((i) => i.itemType)).toEqual(['Charger']);
  });
});

describe('bulk creation', () => {
  it('makes one letter each, in the order given, and audits every one', async () => {
    const [a, b] = [await person('A', '0401'), await person('B', '0402')];
    const [laptopA, laptopB] = [await assetFor(a.id), await assetFor(b.id)];
    const forms = await bulk([
      { toUserId: b.id, items: [{ assetId: laptopB.id }] },
      { toUserId: a.id, items: [{ assetId: laptopA.id }], additionalItems: [{ name: 'Tas' }] },
    ]);
    expect(forms.map((f) => [numberOf(f), f.toUser?.name, f.items.length])).toEqual([
      ['001', 'B', 1],
      ['002', 'A', 2],
    ]);
    const audits = await prisma.auditLog.count({
      where: { resourceType: 'HandoverForm', action: 'CREATE' },
    });
    expect(audits).toBe(2);
  });

  it('makes none, and uses no number, when one asset has moved to someone else', async () => {
    const [a, b] = [await person('A', '0401'), await person('B', '0402')];
    const [laptopA, laptopB] = [await assetFor(a.id), await assetFor(a.id)];
    await expect(
      bulk([
        { toUserId: a.id, items: [{ assetId: laptopA.id }] },
        { toUserId: b.id, items: [{ assetId: laptopB.id }] },
      ]),
    ).rejects.toMatchObject({ code: 'ASSET_HOLDER_CHANGED' });
    expect(await prisma.handoverForm.count()).toBe(0);
    const next = await single({ toUserId: a.id, items: [{ assetId: laptopA.id }] });
    expect(numberOf(next)).toBe('001');
  });

  it('handles the maximum of 100 letters', async () => {
    await prisma.user.createMany({
      data: Array.from({ length: 100 }, (_, i) => ({ name: `Many ${i}`, employeeId: `09${i}` })),
    });
    const people = await prisma.user.findMany({ where: { name: { startsWith: 'Many' } } });
    const forms = await bulk(
      people.map((p) => ({ toUserId: p.id, additionalItems: [{ name: 'Mouse' }] })),
    );
    expect(forms).toHaveLength(100);
    expect(numberOf(forms[99]!)).toBe('100');
  });
});

describe('who still needs a letter', () => {
  const lettersOf = async (userId: string) =>
    (await listCandidates()).find((c) => c.id === userId)?.assets.map((a) => a.letter !== null);

  it('follows the asset: made, cancelled, returned, and handed to someone else', async () => {
    const [a, b] = [await person('A', '0401'), await person('B', '0402')];
    const laptop = await assetFor(a.id);
    const items = [{ assetId: laptop.id }];
    expect(await lettersOf(a.id)).toEqual([false]);

    const first = await single({ toUserId: a.id, department: 'Finance', items });
    expect(await lettersOf(a.id)).toEqual([true]);
    expect((await listCandidates()).find((c) => c.id === a.id)?.department).toBe('Finance');

    await cancelHandoverForm(first!.id, 'wrong laptop', actor);
    expect(await lettersOf(a.id)).toEqual([false]);

    await single({ toUserId: a.id, items });
    await single({ handoverType: 'EMPLOYEE_TO_COMPANY', fromUserId: a.id, items });
    expect(await lettersOf(a.id)).toEqual([false]);

    await prisma.asset.update({ where: { id: laptop.id }, data: { assignedToUserId: b.id } });
    expect(await lettersOf(b.id)).toEqual([false]);
    await single({ handoverType: 'EMPLOYEE_TO_EMPLOYEE', fromUserId: a.id, toUserId: b.id, items });
    expect(await lettersOf(b.id)).toEqual([true]);
  });

  it('lists people who left only while they still hold assets', async () => {
    const holding = await person('Left With Laptop', '0501', { status: 'RESIGNED' });
    const clean = await person('Left Clean', '0502', { status: 'RESIGNED' });
    await assetFor(holding.id);
    const ids = (await listCandidates()).map((c) => c.id);
    expect(ids).toContain(holding.id);
    expect(ids).not.toContain(clean.id);
  });
});

describe('default signatories', () => {
  it('are the usual two, until Settings names someone else or they leave', async () => {
    expect(await getSignatoryDefaults()).toEqual({ handedOverBy: null, acknowledgedBy: null });
    const gufran = await person('Gufran', '101026', { jobPosition: 'HR Executive' });
    const raihan = await person('Raihan', '2503020');
    expect(await getSignatoryDefaults()).toMatchObject({
      handedOverBy: { id: gufran.id, jobPosition: 'HR Executive' },
      acknowledgedBy: { id: raihan.id },
    });

    const { name } = await getCompanySetting();
    await updateCompanySetting(
      { ...nullSettings(name), handedOverByUserId: raihan.id },
      actor,
    );
    await prisma.user.update({ where: { id: raihan.id }, data: { status: 'RESIGNED' } });
    expect(await getSignatoryDefaults()).toEqual({ handedOverBy: null, acknowledgedBy: null });
  });

  function nullSettings(name: string) {
    return {
      name, legalName: null, address: null, city: null, province: null,
      postalCode: null, phone: null, email: null, website: null,
    };
  }
});

describe('downloading', () => {
  it('issues the draft and names the file after the employee', async () => {
    const budi = await person('Budi Santoso', '0101');
    const laptop = await assetFor(budi.id);
    const form = await single({ toUserId: budi.id, items: [{ assetId: laptop.id }] });
    const file = await generateHandoverFormPdf(form!.id, actor);
    expect(file.fileName).toBe('Surat Pernyataan Inventaris - Budi Santoso.pdf');
    expect(file.buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await prisma.handoverForm.findUnique({ where: { id: form!.id } }))?.status).toBe('ISSUED');
    // The letter can now back a movement of that asset.
    await expect(assertFormCoversAsset(prisma, form!.id, laptop.id)).resolves.toBeUndefined();
  });

  it('packs several letters, telling two people with one name apart', async () => {
    const [a, b] = [await person('Budi', '0601'), await person('Budi', '0602')];
    const forms = await bulk(
      [a, b].map((p) => ({ toUserId: p.id, additionalItems: [{ name: 'Mouse' }] })),
    );
    const ids = forms.map((f) => f.id);
    const zip = await downloadHandoverForms(ids, 'zip', actor);
    const text = zip.buffer.toString('latin1');
    expect(text).toContain('Surat Pernyataan Inventaris - Budi.pdf');
    expect(text).toContain('Surat Pernyataan Inventaris - Budi (2).pdf');
    expect(await prisma.handoverForm.count({ where: { status: 'ISSUED' } })).toBe(2);
  });

  it('refuses the whole download when one letter is cancelled, and issues none', async () => {
    const [a, b] = [await person('A', '0701'), await person('B', '0702')];
    const forms = await bulk(
      [a, b].map((p) => ({ toUserId: p.id, additionalItems: [{ name: 'Mouse' }] })),
    );
    await cancelHandoverForm(forms[1]!.id, 'mistake', actor);
    await expect(
      downloadHandoverForms(forms.map((f) => f.id), 'pdf', actor),
    ).rejects.toMatchObject({ code: 'HANDOVER_FORM_CANCELLED' });
    expect(await prisma.handoverForm.count({ where: { status: 'DRAFT' } })).toBe(1);
  });
});
