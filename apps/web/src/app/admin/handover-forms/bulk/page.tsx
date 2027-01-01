"use client";

/**
 * Letters for many employees at once. The assets come from what each person
 * holds, so choosing the people is the only thing that has to be done.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, FileCheck2, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import AdditionalItemsEditor from "@/components/handover/additional-items-editor";
import LetterDownloads from "@/components/handover/letter-downloads";
import SignatoryFields, {
  NO_SIGNATORIES,
  type Signatories,
} from "@/components/handover/signatory-fields";
import Breadcrumb from "@/components/shared/breadcrumb";
import ProtectedRoute from "@/components/shared/protected-route";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiPost } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import {
  additionalItemsError,
  additionalItemsPayload,
  fetchHandoverCandidates,
  handoverKeys,
  type AdditionalItem,
} from "@/lib/handover";
import { cn } from "@/lib/utils";
import type { HandoverCandidate, HandoverFormDetail } from "@/types/admin";

const MAX_LETTERS = 100;

type Filter = "needs" | "assets" | "all";

const FILTERS = [
  { value: "needs", label: "Holds assets without a letter" },
  { value: "assets", label: "Holds assets" },
  { value: "all", label: "All active employees" },
];

interface Choice {
  assetIds: string[];
  department: string;
  additional: AdditionalItem[];
}

/** New assets only; everything they hold when it all has a letter already. */
function defaultChoice(person: HandoverCandidate): Choice {
  const withoutLetter = person.assets.filter((a) => !a.letter);
  const assets = withoutLetter.length > 0 ? withoutLetter : person.assets;
  return { assetIds: assets.map((a) => a.id), department: person.department ?? "", additional: [] };
}

function BulkLettersContent() {
  const queryClient = useQueryClient();
  const {
    data: candidates = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: handoverKeys.candidates,
    queryFn: fetchHandoverCandidates,
    staleTime: 0,
  });

  const [filter, setFilter] = useState<Filter>("needs");
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Record<string, Choice>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [shared, setShared] = useState<AdditionalItem[]>([]);
  const [signatories, setSignatories] = useState<Signatories>(NO_SIGNATORIES);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<HandoverFormDetail[] | null>(null);

  const active = useMemo(() => candidates.filter((c) => c.status === "ACTIVE"), [candidates]);
  const visible = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return active.filter((c) => {
      // Someone already chosen stays in sight when the filter changes.
      const matchesFilter =
        filter === "all" ||
        Boolean(chosen[c.id]) ||
        (filter === "assets" ? c.assets.length > 0 : c.assets.some((a) => !a.letter));
      const text = [
        c.name,
        c.employeeId,
        c.jobPosition,
        ...c.assets.flatMap((a) => [a.assetNumber, a.name, a.serialNumber]),
      ]
        .join(" ")
        .toLowerCase();
      return matchesFilter && words.every((w) => text.includes(w));
    });
  }, [active, filter, search, chosen]);

  // In list order, and only people who still exist after a reload.
  const selected = active.filter((c) => chosen[c.id]);
  const sharedCount = additionalItemsPayload(shared).length;
  const isEmpty = (choice: Choice) =>
    choice.assetIds.length + sharedCount + additionalItemsPayload(choice.additional).length === 0;

  const visibleChosen = visible.filter((c) => chosen[c.id]).length;
  const allVisible = visible.length > 0 && visibleChosen === visible.length;

  const toggle = (person: HandoverCandidate, on: boolean) =>
    setChosen((prev) => {
      const next = { ...prev };
      if (on) next[person.id] = defaultChoice(person);
      else delete next[person.id];
      return next;
    });
  const toggleAll = (on: boolean) =>
    setChosen((prev) => {
      const next = { ...prev };
      for (const person of visible) {
        if (!on) delete next[person.id];
        else next[person.id] ??= defaultChoice(person);
      }
      return next;
    });
  const update = (id: string, fields: Partial<Choice>) =>
    setChosen((prev) => {
      const current = prev[id];
      return current ? { ...prev, [id]: { ...current, ...fields } } : prev;
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const choices = selected.map((person) => ({ person, choice: chosen[person.id]! }));
    const empty = choices.find(({ choice }) => isEmpty(choice));
    const unnamed = choices.find(({ choice }) => additionalItemsError(choice.additional));
    const error =
      selected.length === 0
        ? "Choose at least one employee."
        : selected.length > MAX_LETTERS
          ? `Choose at most ${MAX_LETTERS} employees at a time.`
          : (additionalItemsError(shared) ??
            (unnamed
              ? `Name every additional item for ${unnamed.person.name}.`
              : empty
                ? `${empty.person.name} has nothing on the letter. Add an asset or an additional item.`
                : !signatories.handedOverBy
                  ? "Choose who signs for the company."
                  : null));
    setShowErrors(error !== null);
    if (error) {
      const problem = unnamed ?? empty;
      if (problem) setOpenId(problem.person.id);
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      const forms = await apiPost<HandoverFormDetail[]>("/api/handover-forms/bulk", {
        itOfficerUserId: signatories.handedOverBy,
        acknowledgedByUserId: signatories.acknowledgedBy || null,
        recipients: choices.map(({ person, choice }) => ({
          toUserId: person.id,
          department: choice.department.trim() || null,
          items: choice.assetIds.map((assetId) => ({ assetId })),
          additionalItems: additionalItemsPayload([...shared, ...choice.additional]),
        })),
      });
      setCreated(forms);
      setChosen({});
      setShared([]);
      setOpenId(null);
      window.scrollTo({ top: 0 });
      void queryClient.invalidateQueries({ queryKey: handoverKeys.candidates });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to create the letters"));
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    return <CreatedLetters forms={created} onMore={() => setCreated(null)} />;
  }

  return (
    <form onSubmit={submit} className="p-4 sm:p-6">
      <Breadcrumb
        items={[
          { label: "Handover Forms", href: "/admin/handover-forms" },
          { label: "Create in bulk" },
        ]}
      />
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Create letters in bulk</h1>
        <p className="text-sm text-muted-foreground">
          Choose the employees. Each gets one letter, filled in with the assets they hold.
        </p>
      </div>

      <div className="max-w-5xl space-y-6">
        <section className="rounded-lg border bg-card" data-tour="handover-bulk-employees">
          <div className="space-y-3 border-b p-4">
            <h2 className="text-sm font-semibold">1. Employees</h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[14rem] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  // Enter here should not submit the whole form.
                  onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                  placeholder="Name, employee ID or asset"
                  aria-label="Search employees"
                  className="pl-9"
                />
              </div>
              <SelectField
                value={filter}
                onValueChange={(v) => setFilter(v as Filter)}
                options={FILTERS}
                aria-label="Show"
                className="sm:w-72"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-3 border-b bg-muted/40 px-4 py-2 text-sm font-medium">
            <Checkbox
              checked={allVisible}
              onCheckedChange={toggleAll}
              disabled={visible.length === 0}
            />
            Select all {visible.length} shown
          </label>

          <div className="max-h-[30rem] overflow-y-auto">
            {isPending ? (
              <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-muted-foreground" />
            ) : isError ? (
              <p className="px-4 py-10 text-center text-sm text-destructive">
                Could not load the employees.{" "}
                <button type="button" className="underline" onClick={() => void refetch()}>
                  Try again
                </button>
              </p>
            ) : visible.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                {search
                  ? "No employee matches your search."
                  : filter === "needs"
                    ? "Everyone who holds assets already has a letter."
                    : "No employees to show."}
              </p>
            ) : (
              <ul className="divide-y">
                {visible.map((person) => (
                  <EmployeeRow
                    key={person.id}
                    person={person}
                    choice={chosen[person.id] ?? null}
                    open={openId === person.id && Boolean(chosen[person.id])}
                    invalid={
                      showErrors && Boolean(chosen[person.id]) && isEmpty(chosen[person.id]!)
                    }
                    onToggle={(on) => toggle(person, on)}
                    onOpen={(open) => setOpenId(open ? person.id : null)}
                    onUpdate={(fields) => update(person.id, fields)}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-semibold">2. Additional assets for everyone (optional)</h2>
          <p className="mb-3 mt-0.5 text-xs text-muted-foreground">
            Items that are not registered in the AMS, added to every letter. For one person only,
            use Adjust next to their name.
          </p>
          <AdditionalItemsEditor compact value={shared} onChange={setShared} />
        </section>

        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">3. Signatures</h2>
          <SignatoryFields
            value={signatories}
            onChange={setSignatories}
            prefill
            invalid={showErrors}
          />
        </section>

        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
          <p className="text-sm" aria-live="polite">
            <span className="font-semibold">{selected.length}</span> employee
            {selected.length === 1 ? "" : "s"} selected
            {selected.length > MAX_LETTERS && (
              <span className="text-destructive"> · at most {MAX_LETTERS} at a time</span>
            )}
          </p>
          <button
            type="submit"
            disabled={saving || selected.length === 0 || selected.length > MAX_LETTERS}
            data-tour="handover-bulk-create"
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Create {selected.length || ""} letter{selected.length === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </form>
  );
}

function EmployeeRow({
  person,
  choice,
  open,
  invalid,
  onToggle,
  onOpen,
  onUpdate,
}: {
  person: HandoverCandidate;
  choice: Choice | null;
  open: boolean;
  invalid: boolean;
  onToggle: (on: boolean) => void;
  onOpen: (open: boolean) => void;
  onUpdate: (fields: Partial<Choice>) => void;
}) {
  const checkboxId = `person-${person.id}`;
  const own = choice ? additionalItemsPayload(choice.additional).length : 0;
  const listed = choice
    ? person.assets.filter((a) => choice.assetIds.includes(a.id))
    : person.assets;

  return (
    <li className={cn("px-4 py-3", choice && "bg-primary/5", invalid && "bg-destructive/10")}>
      <div className="flex items-start gap-3">
        <Checkbox
          id={checkboxId}
          checked={choice !== null}
          onCheckedChange={onToggle}
          className="mt-0.5"
        />
        <label
          htmlFor={checkboxId}
          className="grid min-w-0 flex-1 cursor-pointer gap-1 sm:grid-cols-[14rem_1fr] sm:gap-4"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{person.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              ID {person.employeeId}
              {person.jobPosition && ` · ${person.jobPosition}`}
            </span>
          </span>
          <span className="min-w-0 space-y-0.5 text-xs">
            {listed.map((asset) => (
              <span key={asset.id} className="flex min-w-0 flex-wrap items-center gap-x-2">
                <span className="max-w-full truncate">{asset.name}</span>
                <span className="font-mono text-muted-foreground">{asset.assetNumber}</span>
                {asset.letter && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-green-100 px-1.5 text-green-800"
                    title={asset.letter.formNumber}
                  >
                    <FileCheck2 className="h-3 w-3" />
                    Has a letter
                  </span>
                )}
              </span>
            ))}
            {listed.length === 0 && (
              <span className="text-muted-foreground">
                {person.assets.length === 0 ? "Holds no registered assets" : "No assets chosen"}
              </span>
            )}
            {own > 0 && (
              <span className="block text-muted-foreground">
                + {own} additional item{own === 1 ? "" : "s"}
              </span>
            )}
          </span>
        </label>
        {choice && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`Adjust the letter for ${person.name}`}
            onClick={() => onOpen(!open)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs font-medium hover:bg-accent"
          >
            Adjust
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>

      {choice && open && (
        <div className="mt-3 space-y-4 rounded-md border bg-card p-3 sm:ml-[30px]">
          {person.assets.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-xs font-semibold">Assets on the letter</legend>
              <div className="space-y-2">
                {person.assets.map((asset) => (
                  <label key={asset.id} className="flex cursor-pointer items-start gap-2 text-sm">
                    <Checkbox
                      checked={choice.assetIds.includes(asset.id)}
                      onCheckedChange={(on) =>
                        onUpdate({
                          assetIds: on
                            ? [...choice.assetIds, asset.id]
                            : choice.assetIds.filter((id) => id !== asset.id),
                        })
                      }
                    />
                    <span className="min-w-0">
                      {asset.name}{" "}
                      <span className="font-mono text-xs text-muted-foreground">
                        {asset.assetNumber}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div>
            <label htmlFor={`dept-${person.id}`} className="mb-1 block text-xs font-semibold">
              Department / division (optional)
            </label>
            <Input
              id={`dept-${person.id}`}
              value={choice.department}
              maxLength={100}
              placeholder="e.g. Marketing"
              className="max-w-sm"
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              onChange={(e) => onUpdate({ department: e.target.value })}
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold">Additional assets for {person.name} only</p>
            <AdditionalItemsEditor
              compact
              value={choice.additional}
              onChange={(additional) => onUpdate({ additional })}
            />
          </div>
        </div>
      )}
    </li>
  );
}

function CreatedLetters({
  forms,
  onMore,
}: {
  forms: HandoverFormDetail[];
  onMore: () => void;
}) {
  const [downloaded, setDownloaded] = useState(false);
  return (
    <div className="p-4 sm:p-6">
      <Breadcrumb
        items={[
          { label: "Handover Forms", href: "/admin/handover-forms" },
          { label: "Create in bulk" },
        ]}
      />
      <div className="max-w-3xl space-y-4">
        <div className="rounded-lg border border-green-200 bg-green-50 p-4">
          <h1 className="flex items-center gap-2 text-lg font-semibold text-green-900">
            <CheckCircle2 className="h-5 w-5" />
            {forms.length} letter{forms.length === 1 ? "" : "s"} created
          </h1>
          <p className="mb-3 mt-1 text-sm text-green-900">
            {downloaded
              ? "The letters are now issued and locked. Print them, collect the signatures, then upload each scan."
              : "They are drafts until you download them. Open a letter below if you still want to change it."}
          </p>
          <LetterDownloads forms={forms} onDownloaded={() => setDownloaded(true)} />
        </div>

        <ul className="divide-y rounded-lg border bg-card">
          {forms.map((form) => (
            <li key={form.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
              <Link
                href={`/admin/handover-forms/${form.id}`}
                className="font-mono text-xs font-medium text-primary hover:underline"
              >
                {form.formNumber}
              </Link>
              <span className="min-w-0 flex-1 truncate">{form.toUser?.name}</span>
              <span className="text-xs text-muted-foreground">
                {form.items.length} item{form.items.length === 1 ? "" : "s"}
              </span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/handover-forms"
            className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
          >
            Back to all letters
          </Link>
          <button
            type="button"
            onClick={onMore}
            className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            Create more
          </button>
        </div>
      </div>
    </div>
  );
}

export default function BulkLettersPage() {
  return (
    <ProtectedRoute>
      <BulkLettersContent />
    </ProtectedRoute>
  );
}
