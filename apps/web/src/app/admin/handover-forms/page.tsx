"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileCheck2, Loader2, Plus, Search, Users, X } from "lucide-react";
import { toast } from "sonner";
import ProtectedRoute from "@/components/shared/protected-route";
import Breadcrumb from "@/components/shared/breadcrumb";
import IssueLettersButton from "@/components/handover/issue-letters-button";
import LetterDownloads from "@/components/handover/letter-downloads";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiGetPaginated } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import { usePermission } from "@/hooks/use-permission";
import {
  HANDOVER_STATUS_CLASSES,
  HANDOVER_STATUS_LABELS,
  HANDOVER_TYPE_LABELS,
  formatHandoverDate,
} from "@/lib/handover";
import type {
  HandoverFormListItem,
  HandoverFormStatus,
  HandoverType,
} from "@/types/admin";
import type { PaginationMeta } from "@/lib/api";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  ...(Object.keys(HANDOVER_STATUS_LABELS) as HandoverFormStatus[]).map((value) => ({
    value,
    label: HANDOVER_STATUS_LABELS[value],
  })),
];
const TYPE_OPTIONS = [
  { value: "", label: "All types" },
  ...(Object.keys(HANDOVER_TYPE_LABELS) as HandoverType[]).map((value) => ({
    value,
    label: HANDOVER_TYPE_LABELS[value],
  })),
];

function HandoverFormsContent() {
  const canCreate = usePermission("handover-forms:create");

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [page, setPage] = useState(1);

  const [forms, setForms] = useState<HandoverFormListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  // Kept across pages and filters; keyed by id.
  const [selected, setSelected] = useState<Record<string, HandoverFormListItem>>({});

  useEffect(() => {
    if (searchInput === search) return;
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const fetchForms = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      if (typeFilter) params.handoverType = typeFilter;
      const result = await apiGetPaginated<HandoverFormListItem[]>(
        "/api/handover-forms",
        params,
      );
      setForms(result.data);
      setMeta(result.meta);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to load the letters"));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, typeFilter]);

  useEffect(() => {
    void fetchForms();
  }, [fetchForms]);

  const selectedForms = Object.values(selected);
  const selectable = forms.filter((f) => f.status !== "CANCELLED");
  const select = (rows: HandoverFormListItem[], on: boolean) =>
    setSelected((prev) => {
      const next = { ...prev };
      for (const row of rows) {
        if (on) next[row.id] = row;
        else delete next[row.id];
      }
      return next;
    });

  const hasFilters = Boolean(search.trim() || statusFilter || typeFilter);

  return (
    <div className="p-4 sm:p-6">
      <Breadcrumb items={[{ label: "Handover Forms" }]} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight">Handover Forms</h1>
          <p className="text-sm text-muted-foreground">
            Surat Pernyataan Inventaris: the signed letter for assets an employee
            receives or returns. Create it, issue it, print the PDF, collect the
            signatures, then upload the scan.
          </p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/handover-forms/bulk"
              data-tour="handover-forms-bulk"
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent"
            >
              <Users className="h-4 w-4" />
              Create in bulk
            </Link>
            <Link
              href="/admin/handover-forms/new"
              data-tour="handover-forms-create"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              New letter
            </Link>
          </div>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:max-w-sm sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Letter number, employee or asset"
            aria-label="Search letters"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9"
          />
        </div>
        <SelectField
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          options={STATUS_OPTIONS}
          aria-label="Status"
          className="min-w-[9rem] flex-1 sm:w-44 sm:flex-none"
        />
        <SelectField
          value={typeFilter}
          onValueChange={(v) => {
            setTypeFilter(v);
            setPage(1);
          }}
          options={TYPE_OPTIONS}
          aria-label="Type"
          className="min-w-[9rem] flex-1 sm:w-56 sm:flex-none"
        />
      </div>

      {selectedForms.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2">
          <span className="text-sm font-medium">{selectedForms.length} selected</span>
          <IssueLettersButton
            forms={selectedForms}
            onIssued={(issued) => {
              // Still selected, ready to be downloaded.
              select(issued, true);
              void fetchForms();
            }}
          />
          <LetterDownloads forms={selectedForms} />
          <button
            type="button"
            onClick={() => setSelected({})}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
            Clear
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 py-3 pl-4">
                <Checkbox
                  aria-label="Select all letters on this page"
                  checked={selectable.length > 0 && selectable.every((f) => selected[f.id])}
                  onCheckedChange={(on) => select(selectable, on)}
                  disabled={selectable.length === 0}
                />
              </th>
              <th className="px-4 py-3 text-left font-medium">Letter number</th>
              <th className="px-4 py-3 text-left font-medium">Type</th>
              <th className="px-4 py-3 text-left font-medium">Parties</th>
              <th className="px-4 py-3 text-left font-medium">Date</th>
              <th className="px-4 py-3 text-right font-medium">Items</th>
              <th className="px-4 py-3 text-right font-medium">Movements</th>
              <th className="px-4 py-3 text-left font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                </td>
              </tr>
            ) : forms.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  {hasFilters
                    ? "No letters match the current filters."
                    : "No letters yet. Create them in bulk for everyone who already holds assets."}
                </td>
              </tr>
            ) : (
              forms.map((form) => (
                <tr key={form.id} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="w-10 py-3 pl-4">
                    <Checkbox
                      aria-label={`Select ${form.formNumber}`}
                      checked={Boolean(selected[form.id])}
                      onCheckedChange={(on) => select([form], on)}
                      disabled={form.status === "CANCELLED"}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/handover-forms/${form.id}`}
                      className="whitespace-nowrap font-mono text-xs font-medium text-primary hover:underline"
                    >
                      {form.formNumber}
                    </Link>
                    {form.purpose && (
                      <div className="mt-0.5 max-w-xs truncate text-xs text-muted-foreground">
                        {form.purpose}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {HANDOVER_TYPE_LABELS[form.handoverType]}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{form.fromUser?.name ?? <span className="text-muted-foreground">Company</span>}</div>
                    <div className="text-muted-foreground">
                      → {form.toUser?.name ?? "Company"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">{formatHandoverDate(form.handoverDate)}</td>
                  <td className="px-4 py-3 text-right">{form._count.items}</td>
                  <td className="px-4 py-3 text-right">
                    {form._count.movements > 0 ? (
                      form._count.movements
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${HANDOVER_STATUS_CLASSES[form.status]}`}
                    >
                      {form.status === "SIGNED" && <FileCheck2 className="h-3 w-3" />}
                      {HANDOVER_STATUS_LABELS[form.status]}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {meta && meta.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {meta.page} of {meta.totalPages} · {meta.total} letter
            {meta.total === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-md border px-3 py-1.5 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-md border px-3 py-1.5 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function HandoverFormsPage() {
  return (
    <ProtectedRoute>
      <HandoverFormsContent />
    </ProtectedRoute>
  );
}
