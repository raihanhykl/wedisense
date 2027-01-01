"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SelectField } from "@/components/ui/select-field";
import { apiPost, apiPut } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import {
  HANDOVER_TYPE_DESCRIPTIONS,
  HANDOVER_TYPE_LABELS,
  additionalItemsError,
  additionalItemsPayload,
  fetchHandoverCandidates,
  handoverKeys,
  newAdditionalItem,
  partyRequirements,
  type AdditionalItem,
} from "@/lib/handover";
import type {
  HandoverCandidate,
  HandoverFormDetail,
  HandoverParty,
  HandoverType,
} from "@/types/admin";
import AdditionalItemsEditor from "./additional-items-editor";
import HandoverAssetPicker, { type PickedAsset } from "./handover-asset-picker";
import SignatoryFields, { NO_SIGNATORIES, type Signatories } from "./signatory-fields";

const HANDOVER_TYPES = Object.keys(HANDOVER_TYPE_LABELS) as HandoverType[];

interface HandoverFormFieldsProps {
  /** Present when editing an existing draft; absent when creating. */
  existing?: HandoverFormDetail;
}

function pickedFrom(existing: HandoverFormDetail | undefined): PickedAsset[] {
  return (existing?.items ?? []).flatMap((item) =>
    item.assetId
      ? [
          {
            assetId: item.assetId,
            assetNumber: item.assetNumber ?? "",
            assetName: item.assetName,
            serialNumber: item.serialNumber,
            condition: item.condition,
            itemNotes: item.itemNotes ?? "",
          },
        ]
      : [],
  );
}

function additionalFrom(existing: HandoverFormDetail | undefined): AdditionalItem[] {
  return (existing?.items ?? [])
    .filter((item) => !item.assetId)
    .map((item) =>
      newAdditionalItem({
        name: item.itemType ?? "",
        specification: item.assetName,
        serialNumber: item.serialNumber ?? "",
        condition: item.condition,
        itemNotes: item.itemNotes ?? "",
      }),
    );
}

export default function HandoverFormFields({ existing }: HandoverFormFieldsProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const candidates = useQuery({
    queryKey: handoverKeys.candidates,
    queryFn: fetchHandoverCandidates,
    // Who holds what may have changed since the last letter.
    staleTime: 0,
  });

  const [handoverType, setHandoverType] = useState<HandoverType>(
    existing?.handoverType ?? "COMPANY_TO_EMPLOYEE",
  );
  const [fromUserId, setFromUserId] = useState(existing?.fromUser?.id ?? "");
  const [toUserId, setToUserId] = useState(existing?.toUser?.id ?? "");
  const [department, setDepartment] = useState(existing?.department ?? "");
  const [signatories, setSignatories] = useState<Signatories>(
    existing
      ? {
          handedOverBy: existing.itOfficer?.id ?? "",
          acknowledgedBy: existing.acknowledgedBy?.id ?? "",
        }
      : NO_SIGNATORIES,
  );
  const [items, setItems] = useState<PickedAsset[]>(() => pickedFrom(existing));
  const [additional, setAdditional] = useState<AdditionalItem[]>(() => additionalFrom(existing));
  // Assets filled in for the chosen employee; swapped when the choice changes.
  const [autoFilled, setAutoFilled] = useState<string[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);

  const { needsFromUser, needsToUser } = partyRequirements(handoverType);
  const people = useMemo(() => candidates.data ?? [], [candidates.data]);

  /** The assets come from whoever holds them now. */
  const fillFor = (type: HandoverType, fromId: string, toId: string) => {
    const holderId = type === "COMPANY_TO_EMPLOYEE" ? toId : fromId;
    const held = people.find((p) => p.id === holderId)?.assets ?? [];
    const withoutLetter = held.filter((a) => !a.letter);
    const wanted =
      type === "COMPANY_TO_EMPLOYEE" && withoutLetter.length > 0 ? withoutLetter : held;
    const kept = items.filter((i) => !autoFilled.includes(i.assetId));
    const fresh = wanted.filter((a) => !kept.some((k) => k.assetId === a.id));
    setItems([
      ...fresh.map((a) => ({
        assetId: a.id,
        assetNumber: a.assetNumber,
        assetName: a.name,
        serialNumber: a.serialNumber,
        condition: a.condition,
        itemNotes: "",
      })),
      ...kept,
    ]);
    setAutoFilled(fresh.map((a) => a.id));
  };

  const suggestDepartment = (userId: string) =>
    setDepartment(people.find((p) => p.id === userId)?.department ?? "");

  const changeType = (type: HandoverType) => {
    const needs = partyRequirements(type);
    // Switching between receiving and returning usually concerns the same person.
    const only = toUserId || fromUserId;
    const from = needs.needsFromUser ? (needs.needsToUser ? fromUserId : fromUserId || only) : "";
    const to = needs.needsToUser ? (needs.needsFromUser ? toUserId : toUserId || only) : "";
    const isActive = people.find((p) => p.id === to)?.status !== "RESIGNED";
    setHandoverType(type);
    setFromUserId(from);
    setToUserId(isActive ? to : "");
    fillFor(type, from, isActive ? to : "");
  };

  const pickFrom = (id: string) => {
    setFromUserId(id);
    if (handoverType === "EMPLOYEE_TO_COMPANY") suggestDepartment(id);
    fillFor(handoverType, id, toUserId);
  };
  const pickTo = (id: string) => {
    setToUserId(id);
    suggestDepartment(id);
    if (handoverType === "COMPANY_TO_EMPLOYEE") fillFor(handoverType, fromUserId, id);
  };

  const validate = (): string | null => {
    if (needsFromUser && !fromUserId) return "Choose the employee handing the assets over.";
    if (needsToUser && !toUserId) return "Choose the employee receiving the assets.";
    if (needsFromUser && needsToUser && fromUserId === toUserId) {
      return "The two employees must be different people.";
    }
    const itemError = additionalItemsError(additional);
    if (itemError) return itemError;
    if (items.length === 0 && additionalItemsPayload(additional).length === 0) {
      return "Add at least one asset or additional item.";
    }
    if (!signatories.handedOverBy) return "Choose who signs for the company.";
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const error = validate();
    setShowErrors(error !== null);
    if (error) {
      toast.error(error);
      return;
    }

    const payload = {
      handoverType,
      itOfficerUserId: signatories.handedOverBy,
      acknowledgedByUserId: signatories.acknowledgedBy || null,
      fromUserId: needsFromUser ? fromUserId : null,
      toUserId: needsToUser ? toUserId : null,
      department: department.trim() || null,
      items: items.map((item) => ({
        assetId: item.assetId,
        itemNotes: item.itemNotes.trim() || null,
      })),
      additionalItems: additionalItemsPayload(additional),
    };

    setSaving(true);
    try {
      const saved = existing
        ? await apiPut<HandoverFormDetail>(`/api/handover-forms/${existing.id}`, payload)
        : await apiPost<HandoverFormDetail>("/api/handover-forms", payload);
      void queryClient.invalidateQueries({ queryKey: handoverKeys.candidates });
      toast.success(existing ? "Letter updated" : `Letter ${saved.formNumber} created`);
      router.push(`/admin/handover-forms/${saved.id}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to save the letter"));
      setSaving(false);
    }
  };

  const employeeId = handoverType === "EMPLOYEE_TO_COMPANY" ? fromUserId : toUserId;

  return (
    <form onSubmit={handleSubmit} className="space-y-6" data-tour="handover-form">
      <Section title="What happens">
        <RadioGroup
          value={handoverType}
          onValueChange={(v) => changeType(v as HandoverType)}
          aria-label="What happens"
          className="grid gap-3 sm:grid-cols-3"
        >
          {HANDOVER_TYPES.map((type) => (
            <label
              key={type}
              className={`flex cursor-pointer gap-3 rounded-md border p-3 text-sm transition-colors ${
                handoverType === type ? "border-primary bg-primary/5" : "hover:bg-muted/40"
              }`}
            >
              <RadioGroupItem value={type} className="mt-0.5" />
              <span>
                <span className="block font-medium">{HANDOVER_TYPE_LABELS[type]}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {HANDOVER_TYPE_DESCRIPTIONS[type]}
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
      </Section>

      <Section title="Employee">
        {candidates.isError && (
          <p className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Could not load the employees.{" "}
            <button type="button" className="underline" onClick={() => void candidates.refetch()}>
              Try again
            </button>
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {needsFromUser && (
            <EmployeeField
              id="from-user"
              label={needsToUser ? "Handing over" : "Employee returning the assets"}
              value={fromUserId}
              onChange={pickFrom}
              people={people}
              loading={candidates.isPending}
              current={existing?.fromUser ?? null}
              invalid={showErrors && !fromUserId}
            />
          )}
          {needsToUser && (
            <EmployeeField
              id="to-user"
              label={needsFromUser ? "Receiving" : "Employee receiving the assets"}
              value={toUserId}
              onChange={pickTo}
              people={people.filter((p) => p.status === "ACTIVE")}
              loading={candidates.isPending}
              current={existing?.toUser ?? null}
              invalid={showErrors && !toUserId}
            />
          )}
          <div className="min-w-0">
            <label htmlFor="department" className="mb-1 block text-sm font-medium">
              Department / division
            </label>
            <Input
              id="department"
              value={department}
              maxLength={100}
              placeholder="e.g. Marketing"
              onChange={(e) => setDepartment(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Optional. Left empty, the letter has a line to fill in by hand.
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="Assets"
        hint="Filled in with what the employee holds. The condition is copied from each asset when you save."
      >
        <HandoverAssetPicker
          value={items}
          onChange={setItems}
          emptyText={
            employeeId
              ? "No registered assets on this letter. Add one below, or list additional assets only."
              : "Choose an employee first; their assets appear here."
          }
        />
      </Section>

      <Section
        title="Additional assets"
        hint="Items that are not registered in the AMS. They appear as extra rows on the letter."
      >
        <AdditionalItemsEditor
          value={additional}
          onChange={setAdditional}
          data-tour="handover-additional-items"
        />
      </Section>

      <Section title="Signatures">
        <SignatoryFields
          value={signatories}
          onChange={setSignatories}
          prefill={!existing}
          isReturn={handoverType === "EMPLOYEE_TO_COMPANY"}
          invalid={showErrors}
          current={
            existing && {
              handedOverBy: existing.itOfficer,
              acknowledgedBy: existing.acknowledgedBy,
            }
          }
        />
      </Section>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {existing ? "Save changes" : "Create letter"}
        </button>
      </div>
    </form>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function EmployeeField({
  id,
  label,
  value,
  onChange,
  people,
  loading,
  current,
  invalid,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (id: string) => void;
  people: HandoverCandidate[];
  loading: boolean;
  /** The person already on the draft, who may have left since. */
  current: HandoverParty | null;
  invalid: boolean;
}) {
  const options = people.map((p) => ({
    value: p.id,
    label: p.status === "ACTIVE" ? p.name : `${p.name} (${p.status.toLowerCase()})`,
    hint: [
      `ID ${p.employeeId}`,
      p.jobPosition,
      `${p.assets.length} asset${p.assets.length === 1 ? "" : "s"}`,
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  if (current && !people.some((p) => p.id === current.id)) {
    options.unshift({ value: current.id, label: current.name, hint: `ID ${current.employeeId}` });
  }
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
        <span className="ml-0.5 text-red-500">*</span>
      </label>
      <SelectField
        id={id}
        value={value}
        onValueChange={onChange}
        options={options}
        placeholder={loading ? "Loading employees…" : "Choose an employee"}
        disabled={loading}
        invalid={invalid}
      />
    </div>
  );
}
