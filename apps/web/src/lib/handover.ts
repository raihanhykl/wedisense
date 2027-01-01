import { apiGet, apiPost, apiPostBlob } from "@/lib/api";
import type {
  AssetDetail,
  HandoverCandidate,
  HandoverFormDetail,
  HandoverFormListItem,
  HandoverFormStatus,
  HandoverSignatoryDefaults,
  HandoverType,
} from "@/types/admin";

/**
 * Display metadata for handover forms. Kept here rather than inline in the
 * pages so the list, detail, movement picker and timeline badge all agree on
 * wording and colour for a given type/status.
 */

export const HANDOVER_TYPE_LABELS: Record<HandoverType, string> = {
  COMPANY_TO_EMPLOYEE: "Company → Employee",
  EMPLOYEE_TO_EMPLOYEE: "Employee → Employee",
  EMPLOYEE_TO_COMPANY: "Employee → Company",
};

export const HANDOVER_TYPE_DESCRIPTIONS: Record<HandoverType, string> = {
  COMPANY_TO_EMPLOYEE: "An employee receives assets from the company.",
  EMPLOYEE_TO_EMPLOYEE: "An employee takes over assets from a colleague.",
  EMPLOYEE_TO_COMPANY: "An employee returns assets to the company.",
};

export const HANDOVER_STATUS_LABELS: Record<HandoverFormStatus, string> = {
  DRAFT: "Draft",
  ISSUED: "Issued",
  SIGNED: "Signed",
  CANCELLED: "Cancelled",
};

/**
 * What each status means for the operator, shown as helper text so nobody
 * has to guess why a form suddenly stopped being editable.
 */
export const HANDOVER_STATUS_HINTS: Record<HandoverFormStatus, string> = {
  DRAFT: "Still editable, and previewing it changes nothing. Issue it when the content is right.",
  ISSUED: "Final and locked. Print it, collect the signatures, then upload the scan.",
  SIGNED: "Signed scan on file. Ready to be cited by asset movements.",
  CANCELLED: "Cancelled. It can no longer be used for movements.",
};

export const HANDOVER_STATUS_CLASSES: Record<HandoverFormStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  ISSUED: "bg-amber-100 text-amber-800",
  SIGNED: "bg-green-100 text-green-800",
  CANCELLED: "bg-red-100 text-red-800",
};

/** Which party fields a given handover direction actually uses. */
export function partyRequirements(type: HandoverType): {
  needsFromUser: boolean;
  needsToUser: boolean;
} {
  return {
    needsFromUser: type !== "COMPANY_TO_EMPLOYEE",
    needsToUser: type !== "EMPLOYEE_TO_COMPANY",
  };
}

/** A form can only be edited or deleted while it is still a draft. */
export function isEditable(status: HandoverFormStatus): boolean {
  return status === "DRAFT";
}

/** Scans may only be attached once the form has been issued for signature. */
export function canUploadScan(status: HandoverFormStatus): boolean {
  return status === "ISSUED" || status === "SIGNED";
}

export function formatHandoverDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const CONDITION_LABELS: Record<string, string> = {
  NEW: "New",
  GOOD: "Good",
  FAIR: "Fair",
  POOR: "Poor",
  DAMAGED: "Damaged",
};

export const CONDITION_OPTIONS = Object.entries(CONDITION_LABELS).map(([value, label]) => ({
  value,
  label,
}));

/** Something handed over that is not registered in the AMS. */
export interface AdditionalItem {
  /** Client-side row key. */
  key: string;
  name: string;
  specification: string;
  serialNumber: string;
  condition: string;
  itemNotes: string;
}

let itemCounter = 0;
export function newAdditionalItem(fields: Partial<Omit<AdditionalItem, "key">> = {}): AdditionalItem {
  itemCounter += 1;
  return {
    key: `item-${itemCounter}`,
    name: "",
    specification: "",
    serialNumber: "",
    condition: "GOOD",
    itemNotes: "",
    ...fields,
  };
}

/** What the API expects; rows left completely empty are dropped. */
export function additionalItemsPayload(items: AdditionalItem[]) {
  return items
    .filter((i) => [i.name, i.specification, i.serialNumber, i.itemNotes].some((v) => v.trim()))
    .map((i) => ({
      name: i.name.trim(),
      specification: i.specification.trim() || null,
      serialNumber: i.serialNumber.trim() || null,
      condition: i.condition,
      itemNotes: i.itemNotes.trim() || null,
    }));
}

/** The first problem that would make the API refuse these rows. */
export function additionalItemsError(items: AdditionalItem[]): string | null {
  return additionalItemsPayload(items).some((i) => !i.name)
    ? "Every additional item needs a name."
    : null;
}

/** The draft that keeps this asset from moving again, if there is one. */
export function draftLockingAsset(asset: Pick<AssetDetail, "movements">) {
  return asset.movements.find((m) => m.handoverForm?.status === "DRAFT")?.handoverForm ?? null;
}

// ── Requests ───────────────────────────────────────────────────────────

export const handoverKeys = {
  candidates: ["handover", "candidates"] as const,
  signatories: ["handover", "signatories"] as const,
};

export const fetchHandoverCandidates = () =>
  apiGet<HandoverCandidate[]>("/api/handover-forms/candidates");

export const fetchHandoverSignatories = () =>
  apiGet<HandoverSignatoryDefaults>("/api/handover-forms/signatories");

export const issueLetters = (ids: string[]) =>
  apiPost<HandoverFormDetail[]>("/api/handover-forms/issue", { ids });

/** "Surat Pernyataan Inventaris - Nama Karyawan.pdf" */
export function letterFileName(form: Pick<HandoverFormListItem, "toUser" | "fromUser">): string {
  const name = (form.toUser ?? form.fromUser)?.name ?? "-";
  return `Surat Pernyataan Inventaris - ${name.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim()}.pdf`;
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  // Some browsers start reading the blob only after the click handler ends.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadLetters(
  forms: Array<Pick<HandoverFormListItem, "id" | "toUser" | "fromUser">>,
  format: "pdf" | "zip",
): Promise<void> {
  const blob = await apiPostBlob("/api/handover-forms/download", {
    ids: forms.map((f) => f.id),
    format,
  });
  const [only] = forms;
  saveBlob(
    blob,
    forms.length === 1 && only && format === "pdf"
      ? letterFileName(only)
      : `Surat Pernyataan Inventaris - ${forms.length} karyawan.${format}`,
  );
}
