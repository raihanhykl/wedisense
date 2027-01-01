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
  const departmentByUser = new Map<string, string>();
  for (const letter of letters) {
    for (const { assetId } of letter.items) {
      if (assetId && !latestByAsset.has(assetId)) latestByAsset.set(assetId, letter);
    }
    const employeeId = letter.toUserId ?? letter.fromUserId;
    if (employeeId && letter.department && !departmentByUser.has(employeeId)) {
      departmentByUser.set(employeeId, letter.department);
    }
  }

  return people.map(({ assignedAssets, ...person }) => ({
    ...person,
    department: departmentByUser.get(person.id) ?? null,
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

/**
 * Editing is confined to DRAFT. Once the PDF has been generated the number
 * is on paper collecting signatures, so changing the content afterwards
 * would leave the archived scan disagreeing with the database.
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
function buildFormData(input: CreateHandoverFormInput, snapshot: PartySnapshot) {
  return {
    handoverType: input.handoverType,
    itOfficerUserId: input.itOfficerUserId,
    fromUserId: input.fromUserId ?? null,
    toUserId: input.toUserId ?? null,
    acknowledgedByUserId: input.acknowledgedByUserId ?? null,
    fromLocationId: input.fromLocationId,
    toLocationId: input.toLocationId,
    department: input.department,
    purpose: input.purpose,
    notes: input.notes,
    partySnapshot: snapshot as unknown as Prisma.InputJsonValue,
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
      ...buildFormData(input, buildPartySnapshot(input, refs)),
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
    const existing = await requireForm(id, tx);
    assertEditable(existing.status);

    const refs = await loadReferences(tx, [input]);
    await tx.handoverForm.update({
      where: { id },
      data: buildFormData(input, buildPartySnapshot(input, refs)),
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
    const existing = await requireForm(id, tx);
    assertEditable(existing.status);

    // Belt-and-braces: a DRAFT should never have movements against it, but
    // deleting the legal record behind a recorded movement must be
    // impossible regardless of how the form reached this state.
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
    const existing = await requireForm(id, tx);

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

/**
 * Rendering is what issues a letter: once the PDF is out, the number is on
 * paper collecting signatures, so DRAFT becomes ISSUED and is locked. Called
 * only after the render succeeded, so a failed render locks nothing.
 */
async function markIssued(forms: repo.HandoverFormDetail[], userId: string): Promise<void> {
  const drafts = forms.filter((f) => f.status === 'DRAFT');
  if (drafts.length === 0) return;
  await prisma.$transaction(async (tx) => {
    await tx.handoverForm.updateMany({
      where: { id: { in: drafts.map((f) => f.id) }, status: 'DRAFT' },
      data: { status: 'ISSUED', pdfGeneratedAt: new Date() },
    });
    await tx.auditLog.createMany({
      data: drafts.map((form) => ({
        userId,
        action: 'PRINT' as const,
        resourceType: RESOURCE_TYPE,
        resourceId: form.id,
        newValues: { status: 'ISSUED', formNumber: form.formNumber },
      })),
    });
  });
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

export async function generateHandoverFormPdf(id: string, userId: string): Promise<HandoverFile> {
  const form = await getHandoverForm(id);
  assertPrintable(form);
  const letter = toLetter(form, await letterCompany());
  const buffer = await renderHandoverLetters([letter]);
  await markIssued([form], userId);
  return {
    buffer,
    fileName: handoverPdfFileName(letter.employee.name),
    contentType: 'application/pdf',
  };
}

/** Several letters at once: one PDF to print, or a ZIP with a PDF per employee. */
export async function downloadHandoverForms(
  ids: string[],
  format: 'pdf' | 'zip',
  userId: string,
): Promise<HandoverFile> {
  const forms = inOrder(ids, await repo.findDetailsByIds(ids));
  if (forms.length !== ids.length) {
    throw new AppError(404, 'HANDOVER_FORM_NOT_FOUND', 'One or more handover forms were not found');
  }
  forms.forEach(assertPrintable);

  const company = await letterCompany();
  const letters = forms.map((form) => toLetter(form, company));
  const baseName = `Surat Pernyataan Inventaris - ${letters.length} karyawan`;
  let file: HandoverFile;
  if (format === 'pdf') {
    file = {
      buffer: await renderHandoverLetters(letters),
      fileName: `${baseName}.pdf`,
      contentType: 'application/pdf',
    };
  } else {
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
    file = {
      buffer: createZip(entries),
      fileName: `${baseName}.zip`,
      contentType: 'application/zip',
    };
  }
  await markIssued(forms, userId);
  return file;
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
      'Generate and print the PDF before uploading a signed scan',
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

// ── Cross-module guard (used by the movements service) ──────────────────────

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
      'This handover form has not been issued yet — generate its PDF first',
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
