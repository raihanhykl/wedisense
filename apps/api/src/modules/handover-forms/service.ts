import { randomUUID } from 'crypto';
import path from 'path';
import { Prisma, type HandoverFormStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error-handler.js';
import { privateStorage, storage } from '../../lib/storage.js';
import { generateHandoverFormNumbers, todayInJakarta } from '../../utils/document-number.js';
import {
  handoverPdfFileName,
  renderHandoverLetters,
  type HandoverPdfData,
} from '../../lib/handover-pdf.js';
import { createZip } from '../../lib/zip.js';
import { getCompanySetting, getLetterSettings } from '../settings/service.js';
import * as repo from './repository.js';
import type {
  BulkCreateHandoverFormInput,
  CreateHandoverFormInput,
  ListHandoverFormQuery,
  UpdateHandoverFormInput,
} from './schema.js';
import type {
  HandoverCandidate,
  HandoverFormListFilters,
  PartySnapshot,
  PartySnapshotEntry,
  PrismaTransactionClient,
  TransferLetter,
} from './types.js';

const RESOURCE_TYPE = 'HandoverForm';

// ── Read ────────────────────────────────────────────────────────────────────

export function listHandoverForms(filters: HandoverFormListFilters, skip: number, take: number) {
  return repo.findMany(filters, skip, take);
}

export function buildListFilters(query: ListHandoverFormQuery): HandoverFormListFilters {
  return {
    ...(query.search && { search: query.search }),
    ...(query.status?.length && { status: query.status }),
    ...(query.handoverType && { handoverType: query.handoverType }),
    ...(query.dateFrom && { dateFrom: query.dateFrom }),
    ...(query.dateTo && { dateTo: query.dateTo }),
  };
}

export async function getHandoverForm(id: string) {
  const form = await repo.findById(id);
  if (!form) {
    throw new AppError(404, 'HANDOVER_FORM_NOT_FOUND', 'Handover form not found');
  }
  return form;
}

/** Who can be on a letter, what they hold, and which of it already has a letter. */
export async function listCandidates(): Promise<HandoverCandidate[]> {
  const [people, letters] = await Promise.all([
    repo.findPotentialParties(),
    repo.findLettersForCoverage(),
  ]);

  // Newest first, so the first hit is the current one.
  const latestByAsset = new Map<string, (typeof letters)[number]>();
  for (const letter of letters) {
    for (const { assetId } of letter.items) {
      if (assetId && !latestByAsset.has(assetId)) latestByAsset.set(assetId, letter);
    }
  }

  return people.map(({ assignedAssets, ...person }) => ({
    ...person,
    assets: assignedAssets.map(({ product, ...asset }) => {
      // A letter for someone else, or for giving the asset back, says nothing
      // about the person holding it now.
      const letter = latestByAsset.get(asset.id);
      return {
        ...asset,
        category: product.category.name,
        letter:
          letter && letter.toUserId === person.id
            ? { id: letter.id, formNumber: letter.formNumber }
            : null,
      };
    }),
  }));
}

/** The people who sign for the company unless someone else is chosen. */
export async function getSignatoryDefaults() {
  const { handedOverBy, acknowledgedBy } = await getLetterSettings();
  return { handedOverBy, acknowledgedBy };
}

// ── Guards ──────────────────────────────────────────────────────────────────

async function requireForm(id: string, tx?: PrismaTransactionClient) {
  const form = await repo.findBareById(id, tx);
  if (!form) {
    throw new AppError(404, 'HANDOVER_FORM_NOT_FOUND', 'Handover form not found');
  }
  return form;
}

/** As requireForm, and nobody else can change the letter until `tx` ends. */
async function requireFormLocked(id: string, tx: PrismaTransactionClient) {
  await repo.lockForms(tx, [id]);
  return requireForm(id, tx);
}

/**
 * Editing is confined to DRAFT. Once issued, the letter is on paper collecting
 * signatures, so changing the content afterwards would leave the archived scan
 * disagreeing with the database.
 */
function assertEditable(status: HandoverFormStatus): void {
  if (status === 'DRAFT') return;

  if (status === 'CANCELLED') {
    throw new AppError(409, 'HANDOVER_FORM_CANCELLED', 'A cancelled handover form cannot be edited');
  }
  throw new AppError(
    409,
    'HANDOVER_FORM_LOCKED',
    'This form has already been issued for signature and can no longer be edited. Cancel it and create a new one instead.',
  );
}

// ── Snapshot assembly ───────────────────────────────────────────────────────

type LoadedUser = Awaited<ReturnType<typeof repo.findUsersByIds>>[number];
type LoadedAsset = Awaited<ReturnType<typeof repo.findAssetsByIds>>[number];

interface References {
  users: Map<string, LoadedUser>;
  locationNames: Map<string, string>;
  assets: Map<string, LoadedAsset>;
}

/**
 * Loads everything the given forms refer to, in three queries however many
 * forms there are. Doubles as validation: a person, location or asset that is
 * missing or deleted fails here rather than printing a blank.
 */
async function loadReferences(
  tx: PrismaTransactionClient,
  inputs: CreateHandoverFormInput[],
): Promise<References> {
  const unique = (ids: Array<string | null | undefined>) => [
    ...new Set(ids.filter((id): id is string => Boolean(id))),
  ];
  const userIds = unique(
    inputs.flatMap((i) => [i.itOfficerUserId, i.fromUserId, i.toUserId, i.acknowledgedByUserId]),
  );
  const locationIds = unique(inputs.flatMap((i) => [i.fromLocationId, i.toLocationId]));
  const assetIds = unique(inputs.flatMap((i) => i.items.map((item) => item.assetId)));

  const users = new Map((await repo.findUsersByIds(tx, userIds)).map((u) => [u.id, u]));
  const locations = locationIds.length > 0 ? await repo.findLocationsByIds(tx, locationIds) : [];
  const locationNames = new Map(locations.map((l) => [l.id, l.name]));
  const foundAssets = assetIds.length > 0 ? await repo.findAssetsByIds(tx, assetIds) : [];
  const assets = new Map(foundAssets.map((a) => [a.id, a]));

  const missingUser = userIds.find((id) => !users.has(id));
  if (missingUser) {
    throw new AppError(404, 'USER_NOT_FOUND', `Referenced user ${missingUser} was not found`);
  }
  const missingLocation = locationIds.find((id) => !locationNames.has(id));
  if (missingLocation) {
    throw new AppError(
      404,
      'LOCATION_NOT_FOUND',
      `Referenced location ${missingLocation} was not found`,
    );
  }
  const missingAssets = assetIds.filter((id) => !assets.has(id));
  if (missingAssets.length > 0) {
    throw new AppError(
      404,
      'ASSET_NOT_FOUND',
      `Asset(s) not found or deleted: ${missingAssets.join(', ')}`,
    );
  }
  for (const input of inputs) {
    const receiver = input.toUserId ? users.get(input.toUserId) : undefined;
    if (receiver && receiver.status !== 'ACTIVE') {
      throw new AppError(
        409,
        'RECEIVER_NOT_ACTIVE',
        `${receiver.name} is no longer an active employee and cannot receive assets`,
      );
    }
  }
  return { users, locationNames, assets };
}

/**
 * A letter may only hand over what the giving side really has:
 *   company → employee   nobody holds the asset (or the receiver already does,
 *                        when the letter is written after the fact)
 *   employee → …         the employee handing over holds it
 * `moved` are assets whose movement is already recorded against this letter;
 * they are with the receiver by now.
 */
function assertHolders(
  input: Pick<CreateHandoverFormInput, 'handoverType' | 'fromUserId' | 'toUserId'> & {
    items: Array<{ assetId: string }>;
  },
  refs: Pick<References, 'assets' | 'users'>,
  moved: Set<string> = new Set(),
): void {
  for (const { assetId } of input.items) {
    if (moved.has(assetId)) continue;
    const asset = refs.assets.get(assetId)!;
    const holderId = asset.assignedToUserId;

    if (input.handoverType === 'COMPANY_TO_EMPLOYEE') {
      if (holderId && holderId !== input.toUserId) {
        throw new AppError(
          409,
          'ASSET_HAS_HOLDER',
          `${asset.assetNumber} is held by ${asset.assignedTo?.name ?? 'someone else'}. Use Employee → Employee, or return it to the company first.`,
        );
      }
      if (asset.status === 'DISPOSED' || asset.status === 'LOST') {
        throw new AppError(
          409,
          'ASSET_NOT_AVAILABLE',
          `${asset.assetNumber} is ${asset.status.toLowerCase()} and cannot be handed over`,
        );
      }
    } else if (holderId !== input.fromUserId) {
      const giver = input.fromUserId ? refs.users.get(input.fromUserId)?.name : undefined;
      throw new AppError(
        409,
        'ASSET_NOT_HELD',
        `${asset.assetNumber} is not held by ${giver ?? 'the employee handing over'}`,
      );
    }
  }
}

/** The employee the letter is about: whoever returns the assets, else the receiver. */
function employeeIdOf(
  input: Pick<CreateHandoverFormInput, 'handoverType' | 'fromUserId' | 'toUserId'>,
) {
  return input.handoverType === 'EMPLOYEE_TO_COMPANY' ? input.fromUserId : input.toUserId;
}

/**
 * Freezes the display details of every party onto the form, so a printed
 * letter keeps naming whoever signed it.
 */
function buildPartySnapshot(input: CreateHandoverFormInput, refs: References): PartySnapshot {
  const person = (id: string | null | undefined): PartySnapshotEntry | null => {
    const user = id ? refs.users.get(id) : undefined;
    if (!user) return null;
    return {
      userId: user.id,
      name: user.name,
      employeeId: user.employeeId,
      email: user.email,
      jobPosition: user.jobPosition,
    };
  };
  const location = (id: string | null | undefined) =>
    id ? (refs.locationNames.get(id) ?? null) : null;

  return {
    itOfficer: person(input.itOfficerUserId),
    fromUser: person(input.fromUserId),
    toUser: person(input.toUserId),
    acknowledgedBy: person(input.acknowledgedByUserId),
    fromLocationName: location(input.fromLocationId),
    toLocationName: location(input.toLocationId),
  };
}

/**
 * The letter's lines: AMS assets first, then additional items. `condition` is
 * what the receiver signs for, so it is copied now and never re-read later.
 */
function buildItemRows(
  handoverFormId: string,
  input: CreateHandoverFormInput,
  refs: References,
): Prisma.HandoverFormItemCreateManyInput[] {
  const assetRows = input.items.map((item) => {
    const asset = refs.assets.get(item.assetId)!;
    return {
      assetId: asset.id,
      assetNumber: asset.assetNumber,
      itemType: asset.product.category.name,
      assetName: asset.name,
      serialNumber: asset.serialNumber,
      condition: asset.condition,
      itemNotes: item.itemNotes ?? null,
    };
  });
  const additionalRows = input.additionalItems.map((item) => ({
    assetId: null,
    assetNumber: null,
    itemType: item.name,
    assetName: item.specification ?? '',
    serialNumber: item.serialNumber ?? null,
    condition: item.condition,
    itemNotes: item.itemNotes ?? null,
  }));
  return [...assetRows, ...additionalRows].map((row, sortOrder) => ({
    ...row,
    handoverFormId,
    sortOrder,
  }));
}

/** Fields left out of the request stay undefined, which an update leaves alone. */
function buildFormData(input: CreateHandoverFormInput, refs: References) {
  const employeeId = employeeIdOf(input);
  return {
    handoverType: input.handoverType,
    itOfficerUserId: input.itOfficerUserId,
    fromUserId: input.fromUserId ?? null,
    toUserId: input.toUserId ?? null,
    acknowledgedByUserId: input.acknowledgedByUserId ?? null,
    fromLocationId: input.fromLocationId,
    toLocationId: input.toLocationId,
    // Employees have no department field; their job position stands in for it.
    department: (employeeId && refs.users.get(employeeId)?.jobPosition) || null,
    purpose: input.purpose,
    notes: input.notes,
    partySnapshot: buildPartySnapshot(input, refs) as unknown as Prisma.InputJsonValue,
  };
}

// ── Create ──────────────────────────────────────────────────────────────────

async function createLetters(
  tx: PrismaTransactionClient,
  inputs: CreateHandoverFormInput[],
  refs: References,
  userId: string,
): Promise<string[]> {
  const handoverDate = todayInJakarta();
  // Inside the transaction: if anything fails, the counter rolls back too.
  const formNumbers = await generateHandoverFormNumbers(tx, handoverDate, inputs.length);

  const letters = inputs.map((input, i) => ({
    input,
    id: randomUUID(),
    formNumber: formNumbers[i]!,
  }));
  await tx.handoverForm.createMany({
    data: letters.map(({ input, id, formNumber }) => ({
      ...buildFormData(input, refs),
      id,
      formNumber,
      handoverDate,
      createdByUserId: userId,
    })),
  });
  await repo.createItemsInTransaction(
    tx,
    letters.flatMap(({ input, id }) => buildItemRows(id, input, refs)),
  );
  await tx.auditLog.createMany({
    data: letters.map(({ input, id, formNumber }) => ({
      userId,
      action: 'CREATE' as const,
      resourceType: RESOURCE_TYPE,
      resourceId: id,
      newValues: {
        formNumber,
        handoverType: input.handoverType,
        itemCount: input.items.length + input.additionalItems.length,
      },
    })),
  });
  return letters.map((l) => l.id);
}

export async function createHandoverForm(input: CreateHandoverFormInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const refs = await loadReferences(tx, [input]);
    assertHolders(input, refs);
    const [id] = await createLetters(tx, [input], refs, userId);
    return repo.findById(id!, tx);
  });
}

/** One letter per employee for what they already hold: all are made, or none. */
export async function bulkCreateHandoverForms(input: BulkCreateHandoverFormInput, userId: string) {
  const inputs: CreateHandoverFormInput[] = input.recipients.map((recipient) => ({
    ...recipient,
    handoverType: 'COMPANY_TO_EMPLOYEE',
    itOfficerUserId: input.itOfficerUserId,
    acknowledgedByUserId: input.acknowledgedByUserId,
  }));

  const ids = await prisma.$transaction(
    async (tx) => {
      const refs = await loadReferences(tx, inputs);
      // The list was prepared from an earlier look at who holds what; an asset
      // may have changed hands since then.
      for (const recipient of input.recipients) {
        for (const { assetId } of recipient.items) {
          const asset = refs.assets.get(assetId)!;
          if (asset.assignedToUserId !== recipient.toUserId) {
            throw new AppError(
              409,
              'ASSET_HOLDER_CHANGED',
              `${asset.assetNumber} is no longer assigned to ${refs.users.get(recipient.toUserId)!.name}. Reload the page and try again.`,
            );
          }
        }
      }
      return createLetters(tx, inputs, refs, userId);
    },
    { timeout: 30_000 },
  );

  const forms = await repo.findDetailsByIds(ids);
  return inOrder(ids, forms);
}

/**
 * The letter for an asset that is changing hands on its edit page: one already
 * prepared for this handover, otherwise a new draft. Runs inside the edit's
 * transaction, before the movement is recorded.
 */
export async function letterForTransfer(
  tx: PrismaTransactionClient,
  transfer: { assetId: string; fromUserId: string | null; toUserId: string | null },
  userId: string,
): Promise<TransferLetter> {
  const { assetId, fromUserId, toUserId } = transfer;
  const handoverType = !fromUserId
    ? 'COMPANY_TO_EMPLOYEE'
    : toUserId
      ? 'EMPLOYEE_TO_EMPLOYEE'
      : 'EMPLOYEE_TO_COMPANY';

  const prepared = await repo.findPreparedLetter(tx, { handoverType, ...transfer });
  if (prepared) {
    await repo.lockForms(tx, [prepared.id]);
    // It may have been cancelled or changed while waiting for the lock.
    const current = await repo.findPreparedLetter(tx, { handoverType, ...transfer });
    const form = current?.id === prepared.id ? await repo.findBareById(prepared.id, tx) : null;
    if (form) return { id: form.id, formNumber: form.formNumber, status: form.status };
  }

  const { handedOverBy, acknowledgedBy } = await getLetterSettings();
  const input: CreateHandoverFormInput = {
    handoverType,
    itOfficerUserId: handedOverBy?.id ?? userId,
    acknowledgedByUserId: acknowledgedBy?.id ?? null,
    fromUserId,
    toUserId,
    items: [{ assetId }],
    additionalItems: [],
  };
  const refs = await loadReferences(tx, [input]);
  const [id] = await createLetters(tx, [input], refs, userId);
  const form = (await repo.findBareById(id!, tx))!;
  return { id: form.id, formNumber: form.formNumber, status: form.status };
}

function inOrder<T extends { id: string }>(ids: string[], forms: T[]): T[] {
  const byId = new Map(forms.map((f) => [f.id, f]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// ── Update ──────────────────────────────────────────────────────────────────

export async function updateHandoverForm(
  id: string,
  input: UpdateHandoverFormInput,
  userId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await requireFormLocked(id, tx);
    assertEditable(existing.status);

    // Recorded movements cannot be rewritten, so the letter must keep saying
    // who gave those assets to whom.
    const moved = await repo.findMovedAssetIds(tx, id);
    if (moved.size > 0) {
      const sameParties =
        input.handoverType === existing.handoverType &&
        (input.fromUserId ?? null) === existing.fromUserId &&
        (input.toUserId ?? null) === existing.toUserId;
      const listed = new Set(input.items.map((i) => i.assetId));
      if (!sameParties || [...moved].some((assetId) => !listed.has(assetId))) {
        throw new AppError(
          409,
          'HANDOVER_FORM_IN_USE',
          'The assets on this letter have already changed hands, so the employees and those assets cannot be changed',
        );
      }
    }

    const refs = await loadReferences(tx, [input]);
    assertHolders(input, refs, moved);
    await tx.handoverForm.update({
      where: { id },
      data: buildFormData(input, refs),
    });

    // Items are replaced wholesale rather than diffed: they are a frozen
    // snapshot with no identity of their own, so a rewrite is both simpler
    // and guaranteed to leave no stale rows behind.
    await repo.deleteItemsInTransaction(tx, id);
    const itemRows = buildItemRows(id, input, refs);
    await repo.createItemsInTransaction(tx, itemRows);

    await repo.createAuditLogInTransaction(tx, {
      userId,
      action: 'UPDATE',
      resourceType: RESOURCE_TYPE,
      resourceId: id,
      oldValues: {
        handoverType: existing.handoverType,
        toUserId: existing.toUserId,
        fromUserId: existing.fromUserId,
      } as unknown as Prisma.InputJsonValue,
      newValues: {
        handoverType: input.handoverType,
        toUserId: input.toUserId ?? null,
        fromUserId: input.fromUserId ?? null,
        itemCount: itemRows.length,
      } as unknown as Prisma.InputJsonValue,
    });

    return repo.findById(id, tx);
  });
}

// ── Delete / cancel ─────────────────────────────────────────────────────────

export async function deleteHandoverForm(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await requireFormLocked(id, tx);
    assertEditable(existing.status);

    // A draft made by editing an asset is the record behind that movement.
    const movementCount = await repo.countMovements(id, tx);
    if (movementCount > 0) {
      throw new AppError(
        409,
        'HANDOVER_FORM_IN_USE',
        `This form is referenced by ${movementCount} asset movement(s) and cannot be deleted`,
      );
    }

    await tx.handoverForm.update({ where: { id }, data: { deletedAt: new Date() } });

    await repo.createAuditLogInTransaction(tx, {
      userId,
      action: 'DELETE',
      resourceType: RESOURCE_TYPE,
      resourceId: id,
      oldValues: { formNumber: existing.formNumber } as unknown as Prisma.InputJsonValue,
    });
  });
}

export async function cancelHandoverForm(id: string, reason: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await requireFormLocked(id, tx);

    if (existing.status === 'CANCELLED') {
      throw new AppError(409, 'HANDOVER_FORM_CANCELLED', 'This form is already cancelled');
    }

    const movementCount = await repo.countMovements(id, tx);
    if (movementCount > 0) {
      throw new AppError(
        409,
        'HANDOVER_FORM_IN_USE',
        `This form is referenced by ${movementCount} asset movement(s) and cannot be cancelled`,
      );
    }

    // Reason is appended rather than replacing notes so the original
    // context survives alongside the cancellation record.
    const notes = existing.notes ? `${existing.notes}\n\n[CANCELLED] ${reason}` : `[CANCELLED] ${reason}`;

    await tx.handoverForm.update({ where: { id }, data: { status: 'CANCELLED', notes } });

    await repo.createAuditLogInTransaction(tx, {
      userId,
      action: 'UPDATE',
      resourceType: RESOURCE_TYPE,
      resourceId: id,
      oldValues: { status: existing.status } as unknown as Prisma.InputJsonValue,
      newValues: { status: 'CANCELLED', reason } as unknown as Prisma.InputJsonValue,
    });

    return repo.findById(id, tx);
  });
}

// ── Issue ───────────────────────────────────────────────────────────────────

/**
 * Makes drafts final: their content is locked, they can collect signatures, and
 * the assets they hand over may move again. All are issued, or none.
 */
export async function issueHandoverForms(ids: string[], userId: string) {
  return prisma.$transaction(
    async (tx) => {
      await repo.lockForms(tx, ids);
      const forms = inOrder(ids, await repo.findDetailsByIds(ids, tx));
      if (forms.length !== ids.length) {
        throw new AppError(404, 'HANDOVER_FORM_NOT_FOUND', 'One or more letters were not found');
      }
      const issued = forms.find((form) => form.status !== 'DRAFT');
      if (issued) {
        throw new AppError(
          409,
          'HANDOVER_FORM_NOT_DRAFT',
          `Letter ${issued.formNumber} is not a draft, so it cannot be issued`,
        );
      }

      // An asset may have changed hands since the draft was written.
      const assetIds = forms.flatMap((f) => f.items.flatMap((i) => i.assetId ?? []));
      const assets = new Map(
        (await repo.findAssetsByIds(tx, assetIds)).map((asset) => [asset.id, asset]),
      );
      for (const form of forms) {
        const items = form.items.flatMap(({ assetId, assetNumber }) => {
          if (!assetId) return [];
          if (!assets.has(assetId)) {
            throw new AppError(
              404,
              'ASSET_NOT_FOUND',
              `${assetNumber} on letter ${form.formNumber} has been deleted. Remove it from the draft first.`,
            );
          }
          return [{ assetId }];
        });
        const users = new Map(
          (form.fromUserId ? await repo.findUsersByIds(tx, [form.fromUserId]) : []).map((u) => [
            u.id,
            u,
          ]),
        );
        const moved = new Set(form.movements.map((m) => m.asset.id));
        assertHolders({ ...form, items }, { assets, users }, moved);
      }

      await tx.handoverForm.updateMany({
        where: { id: { in: ids } },
        data: { status: 'ISSUED' },
      });
      await tx.auditLog.createMany({
        data: forms.map((form) => ({
          userId,
          action: 'UPDATE' as const,
          resourceType: RESOURCE_TYPE,
          resourceId: form.id,
          oldValues: { status: 'DRAFT' },
          newValues: { status: 'ISSUED', formNumber: form.formNumber },
        })),
      });
      return inOrder(ids, await repo.findDetailsByIds(ids, tx));
    },
    { timeout: 30_000 },
  );
}

// ── PDF ─────────────────────────────────────────────────────────────────────

/** AMS numbers identical devices "… - Unit 3"; that is not part of the model name. */
function specificationOf(assetName: string): string | null {
  return assetName.replace(/\s+-\s+Unit \d+$/i, '').trim() || null;
}

function toLetter(
  form: repo.HandoverFormDetail,
  company: { legalName: string; logoPath: string | null },
): HandoverPdfData {
  const snapshot = form.partySnapshot as unknown as PartySnapshot | null;
  // The live rows are only a fallback for forms without a snapshot.
  const from = snapshot?.fromUser ?? form.fromUser;
  const to = snapshot?.toUser ?? form.toUser;
  const officer = snapshot?.itOfficer ?? form.itOfficer;
  const acknowledged = snapshot?.acknowledgedBy ?? null;
  const employee = form.handoverType === 'EMPLOYEE_TO_COMPANY' ? from : to;

  return {
    formNumber: form.formNumber,
    handoverType: form.handoverType,
    letterDate: form.handoverDate,
    companyName: company.legalName,
    logoPath: company.logoPath,
    employee: {
      name: employee?.name ?? '-',
      employeeId: employee?.employeeId ?? '-',
      department: form.department,
    },
    previousHolder:
      form.handoverType === 'EMPLOYEE_TO_EMPLOYEE' && from
        ? `${from.name} (ID ${from.employeeId})`
        : null,
    companySignatory: {
      name: officer.name,
      jobPosition: snapshot?.itOfficer?.jobPosition ?? null,
    },
    acknowledgedBy: acknowledged
      ? { name: acknowledged.name, jobPosition: acknowledged.jobPosition ?? null }
      : null,
    items: form.items.map((item) => ({
      itemType: item.itemType,
      specification: specificationOf(item.assetName),
      assetNumber: item.assetNumber,
      serialNumber: item.serialNumber,
      condition: item.condition,
      itemNotes: item.itemNotes,
    })),
  };
}

function assertPrintable(form: { status: HandoverFormStatus; formNumber: string }): void {
  if (form.status !== 'CANCELLED') return;
  throw new AppError(
    409,
    'HANDOVER_FORM_CANCELLED',
    `Cannot generate a PDF for a cancelled handover form (${form.formNumber})`,
  );
}

async function letterCompany() {
  const [company, letter] = await Promise.all([getCompanySetting(), getLetterSettings()]);
  return { legalName: letter.legalName, logoPath: resolveLogoPath(company.logoUrl) };
}

export interface HandoverFile {
  buffer: Buffer;
  fileName: string;
  contentType: string;
}

export async function generateHandoverFormPdf(id: string): Promise<HandoverFile> {
  const form = await getHandoverForm(id);
  assertPrintable(form);
  const letter = toLetter(form, await letterCompany());
  return {
    buffer: await renderHandoverLetters([letter]),
    fileName: handoverPdfFileName(letter.employee.name),
    contentType: 'application/pdf',
  };
}

/** Several letters at once: one PDF to print, or a ZIP with a PDF per employee. */
export async function downloadHandoverForms(
  ids: string[],
  format: 'pdf' | 'zip',
): Promise<HandoverFile> {
  const forms = inOrder(ids, await repo.findDetailsByIds(ids));
  if (forms.length !== ids.length) {
    throw new AppError(404, 'HANDOVER_FORM_NOT_FOUND', 'One or more handover forms were not found');
  }
  forms.forEach(assertPrintable);

  const company = await letterCompany();
  const letters = forms.map((form) => toLetter(form, company));
  const baseName = `Surat Pernyataan Inventaris - ${letters.length} karyawan`;
  if (format === 'pdf') {
    return {
      buffer: await renderHandoverLetters(letters),
      fileName: `${baseName}.pdf`,
      contentType: 'application/pdf',
    };
  }

  const entries = [];
  const used = new Set<string>();
  for (const letter of letters) {
    // Two letters for one person, or two people with one name.
    const name = handoverPdfFileName(letter.employee.name);
    let unique = name;
    for (let n = 2; used.has(unique.toLowerCase()); n++) {
      unique = name.replace(/\.pdf$/, ` (${n}).pdf`);
    }
    used.add(unique.toLowerCase());
    entries.push({ name: unique, data: await renderHandoverLetters([letter]) });
  }
  return {
    buffer: createZip(entries),
    fileName: `${baseName}.zip`,
    contentType: 'application/zip',
  };
}

/**
 * Maps the stored public logo URL ("/uploads/company/logo-x.png?v=123") back
 * to an absolute path pdfkit can read. Returns null for anything that
 * doesn't look like a local upload so a stray external URL can't be turned
 * into a filesystem read.
 */
function resolveLogoPath(logoUrl: string | null): string | null {
  if (!logoUrl) return null;

  const withoutQuery = logoUrl.split('?')[0] ?? '';
  const prefix = '/uploads/';
  if (!withoutQuery.startsWith(prefix)) return null;

  const relative = withoutQuery.slice(prefix.length);
  // Reject traversal outright rather than relying on the caller's input
  // being trustworthy.
  if (!relative || relative.includes('..')) return null;

  return storage.getAbsolutePath(relative);
}

// ── Signed scan ─────────────────────────────────────────────────────────────

const SCAN_MAX_BYTES = 10 * 1024 * 1024;

function scanRelativePath(formId: string): string {
  return path.join('handover-scans', `${formId}.pdf`);
}

/**
 * Stores the scanned, wet-signed document and moves the form to SIGNED.
 *
 * Only ISSUED (or already-SIGNED, for a re-scan) forms accept a scan: a
 * DRAFT has never been printed, so a "signed" scan of it would be a
 * document nobody could have signed.
 */
export async function attachSignedScan(
  id: string,
  file: { buffer: Buffer; originalname: string },
  userId: string,
) {
  const existing = await requireForm(id);

  if (existing.status === 'DRAFT') {
    throw new AppError(
      409,
      'HANDOVER_FORM_NOT_ISSUED',
      'Issue the letter before uploading a signed scan',
    );
  }
  if (existing.status === 'CANCELLED') {
    throw new AppError(
      409,
      'HANDOVER_FORM_CANCELLED',
      'Cannot attach a scan to a cancelled handover form',
    );
  }

  if (file.buffer.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'Uploaded scan is empty');
  }
  if (file.buffer.length > SCAN_MAX_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', 'Scan must be 10MB or smaller');
  }
  // Content check, not extension: a renamed .exe must not land in storage.
  if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Scan must be a PDF file (missing %PDF- header)',
    );
  }

  const relativePath = scanRelativePath(id);
  await privateStorage.save(relativePath, file.buffer);

  return prisma.$transaction(async (tx) => {
    await tx.handoverForm.update({
      where: { id },
      data: {
        status: 'SIGNED',
        scanFilePath: relativePath,
        scanFileName: file.originalname,
        scanFileSize: file.buffer.length,
        scanUploadedAt: new Date(),
        scanUploadedByUserId: userId,
      },
    });

    await repo.createAuditLogInTransaction(tx, {
      userId,
      action: 'UPDATE',
      resourceType: RESOURCE_TYPE,
      resourceId: id,
      oldValues: { status: existing.status } as unknown as Prisma.InputJsonValue,
      newValues: {
        status: 'SIGNED',
        scanFileName: file.originalname,
      } as unknown as Prisma.InputJsonValue,
    });

    return repo.findById(id, tx);
  });
}

export async function getSignedScan(
  id: string,
): Promise<{ absolutePath: string; fileName: string }> {
  const form = await requireForm(id);

  if (!form.scanFilePath) {
    throw new AppError(404, 'SCAN_NOT_FOUND', 'No signed scan has been uploaded for this form');
  }

  const absolutePath = privateStorage.getAbsolutePath(form.scanFilePath);
  const exists = await privateStorage.exists(form.scanFilePath);
  if (!exists) {
    throw new AppError(
      404,
      'SCAN_FILE_MISSING',
      'The signed scan is recorded but its file is missing from storage',
    );
  }

  return { absolutePath, fileName: form.scanFileName ?? `${form.formNumber}.pdf` };
}

/** Removes a mis-uploaded scan and returns the form to ISSUED. */
export async function deleteSignedScan(id: string, userId: string) {
  const existing = await requireForm(id);

  if (!existing.scanFilePath) {
    throw new AppError(404, 'SCAN_NOT_FOUND', 'No signed scan has been uploaded for this form');
  }

  await privateStorage.delete(existing.scanFilePath);

  return prisma.$transaction(async (tx) => {
    await tx.handoverForm.update({
      where: { id },
      data: {
        status: 'ISSUED',
        scanFilePath: null,
        scanFileName: null,
        scanFileSize: null,
        scanUploadedAt: null,
        scanUploadedByUserId: null,
      },
    });

    await repo.createAuditLogInTransaction(tx, {
      userId,
      action: 'DELETE',
      resourceType: RESOURCE_TYPE,
      resourceId: id,
      oldValues: { scanFileName: existing.scanFileName } as unknown as Prisma.InputJsonValue,
      newValues: { status: 'ISSUED' } as unknown as Prisma.InputJsonValue,
    });

    return repo.findById(id, tx);
  });
}

// ── Cross-module guards (used by the movements and assets services) ─────────

/**
 * An asset stays put until the letter for its last handover is issued. Call
 * inside the transaction that moves it, before reading the asset: the lock also
 * makes two people moving the same asset take turns.
 */
export async function lockAssetsForMovement(
  tx: PrismaTransactionClient,
  assetIds: string[],
): Promise<void> {
  await repo.lockAssets(tx, assetIds);
  const waiting = await repo.findMovementAwaitingLetter(tx, assetIds);
  if (waiting) {
    throw new AppError(
      409,
      'ASSET_AWAITING_LETTER',
      `${waiting.asset.assetNumber} is locked: letter ${waiting.handoverForm!.formNumber} is still a draft. Issue the letter first.`,
    );
  }
}

/**
 * Validates that a movement may cite this form, and that the asset being
 * moved actually appears on it. Called inside the movement's transaction so
 * a bad link can never be committed.
 *
 * Without the membership check, an operator could attach a BAST for
 * employee A's laptop to a movement for employee B's monitor and the
 * paperwork trail would silently be wrong.
 */
export async function assertFormCoversAsset(
  tx: PrismaTransactionClient,
  handoverFormId: string,
  assetId: string,
): Promise<void> {
  const form = await repo.findBareById(handoverFormId, tx);
  if (!form) {
    throw new AppError(404, 'HANDOVER_FORM_NOT_FOUND', 'Handover form not found');
  }
  if (form.status === 'CANCELLED') {
    throw new AppError(
      400,
      'HANDOVER_FORM_CANCELLED',
      'Cannot record a movement against a cancelled handover form',
    );
  }
  if (form.status === 'DRAFT') {
    throw new AppError(
      400,
      'HANDOVER_FORM_NOT_ISSUED',
      'This handover form has not been issued yet',
    );
  }

  const item = await tx.handoverFormItem.findUnique({
    where: { handoverFormId_assetId: { handoverFormId, assetId } },
    select: { id: true },
  });

  if (!item) {
    throw new AppError(
      400,
      'ASSET_NOT_IN_HANDOVER_FORM',
      `Asset is not listed on handover form ${form.formNumber}`,
    );
  }
}
