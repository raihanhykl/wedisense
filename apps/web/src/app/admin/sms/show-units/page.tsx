"use client";

import { Suspense, useCallback, useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatDateTime } from "@/lib/sms/labels";
import { DateRangePicker } from "@/components/ui/date-picker";
import {
  ListPagination,
  ListTabs,
  ListToolbar,
  SortHeader,
  type SortChoice,
} from "@/components/sms/list-controls";
import { useShowroom } from "@/components/sms/showroom-context";
import { useListParams } from "@/hooks/use-list-params";
import { useOnShowroomChange, useSmsList } from "@/hooks/use-sms-list";
import { ReturnShowUnitDialog } from "@/components/sms/show-units/return-show-unit-dialog";
import { SMS_PERMISSIONS } from "@wedisense/shared";
import { cn } from "@/lib/utils";
import type { ShowLoanRow } from "@/lib/sms/show-loans-types";

type StatusFilter = "out" | "overdue" | "returned" | "all";

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: "out", label: "Out" },
  { value: "overdue", label: "Overdue" },
  { value: "returned", label: "Returned" },
  { value: "all", label: "All" },
];

// ── Overdue badge ──────────────────────────────────────────────────────

function OverdueBadge({ days }: { days: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
      Overdue · {days}d
    </span>
  );
}

// ── Status badge ──────────────────────────────────────────────────────

function ShowLoanStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    OUT: "bg-cyan-100 text-cyan-800",
    OVERDUE: "bg-red-100 text-red-800",
    RETURNED: "bg-slate-100 text-slate-700",
  };
  const labels: Record<string, string> = {
    OUT: "Out",
    OVERDUE: "Overdue",
    RETURNED: "Returned",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        styles[status] ?? "bg-muted text-muted-foreground",
      )}
    >
      {labels[status] ?? status}
    </span>
  );
}

// ── Inner component (uses useSearchParams) ────────────────────────────

const DEFAULTS = {
  status: "out",
  search: "",
  dateFrom: "",
  dateTo: "",
  sortBy: "dispatchedAt",
  sortOrder: "desc",
  page: "1",
};

const SORT_CHOICES: SortChoice[] = [
  { label: "Dispatched, newest first", sortBy: "dispatchedAt", sortOrder: "desc" },
  { label: "Dispatched, oldest first", sortBy: "dispatchedAt", sortOrder: "asc" },
  { label: "Planned return, soonest first", sortBy: "expectedReturnDate", sortOrder: "asc" },
  { label: "Planned return, latest first", sortBy: "expectedReturnDate", sortOrder: "desc" },
  { label: "Event, A–Z", sortBy: "eventName", sortOrder: "asc" },
  { label: "Event, Z–A", sortBy: "eventName", sortOrder: "desc" },
];

function ShowUnitsInner() {
  const { showroom, can } = useShowroom();
  const { params, setParams } = useListParams(DEFAULTS);
  const statusFilter = STATUS_TABS.find((t) => t.value === params.status)?.value ?? "out";
  const { search, dateFrom, dateTo } = params;

  const { rows: loans, meta, loading, isUpdating, error, reload } = useSmsList<ShowLoanRow>(
    "/api/sms/show-loans",
    { ...params, status: statusFilter, showroomId: showroom?.id },
    { scope: `${showroom?.id}:${statusFilter}`, errorText: "Failed to load show loans." },
  );
  useOnShowroomChange(
    showroom?.id,
    useCallback(() => setParams({}), [setParams]),
  );

  const [returnDialog, setReturnDialog] = useState<ShowLoanRow | null>(null);

  const canManage = can(SMS_PERMISSIONS.SHOW_UNITS_MANAGE);

  const handleReturnSuccess = () => {
    setReturnDialog(null);
    reload();
  };

  if (!showroom) return null;

  return (
    <div className="p-4 md:p-6" data-tour="sms-show-units-list">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Show Units</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Units currently dispatched to show events or recently returned.
          </p>
        </div>
      </div>

      <ListTabs
        label="Loan status"
        tabs={STATUS_TABS}
        value={statusFilter}
        onChange={(value) => setParams({ status: value })}
      />
      <ListToolbar
        search={search}
        onSearch={(value) => setParams({ search: value })}
        searchPlaceholder="Search VIN, event or location"
        busy={isUpdating}
        activeCount={[search, dateFrom || dateTo].filter(Boolean).length}
        onClear={() => setParams({ search: "", dateFrom: "", dateTo: "" })}
        sort={params}
        sortChoices={SORT_CHOICES}
        onSort={setParams}
      >
        <DateRangePicker
          label="Dispatched"
          value={{ from: dateFrom, to: dateTo }}
          onValueChange={({ from, to }) => setParams({ dateFrom: from, dateTo: to })}
          className="md:w-72"
        />
      </ListToolbar>

      {error && (
        <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Mobile cards */}
      {loading ? (
        <div className="space-y-3 md:hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
      ) : loans.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground md:hidden">
          No show loans found for this filter.
        </div>
      ) : (
        <div className="space-y-3 md:hidden">
          {loans.map((loan) => (
            <div key={loan.id} className="rounded-lg border bg-card p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link
                    href={`/admin/sms/units/${loan.unitId}`}
                    className="font-mono font-medium text-primary hover:underline"
                  >
                    {loan.unit.vin}
                  </Link>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {loan.unit.variant.modelName} · {loan.unit.variant.variantName} · {loan.unit.variant.color}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {loan.overdue && loan.daysOverdue > 0 ? (
                    <OverdueBadge days={loan.daysOverdue} />
                  ) : (
                    <ShowLoanStatusBadge status={loan.status} />
                  )}
                </div>
              </div>
              <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                <div>
                  <span className="font-medium text-foreground">{loan.eventName}</span>
                  {" — "}
                  {loan.eventLocation}
                </div>
                {loan.pic && <div>PIC: {loan.pic.name}</div>}
                <div>Dispatched: {formatDateTime(loan.dispatchedAt)}</div>
                <div>Planned return: {formatDate(loan.expectedReturnDate)}</div>
                {loan.returnedAt && <div>Returned: {formatDateTime(loan.returnedAt)}</div>}
              </div>
              {canManage && !loan.returnedAt && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setReturnDialog(loan)}
                    data-tour="sms-unit-record-show-return"
                    className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent"
                  >
                    Record return
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <table className="w-full min-w-[800px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="px-4 py-3 text-left font-medium">VIN</th>
              <th className="px-4 py-3 text-left font-medium">Model / Variant / Colour</th>
              <SortHeader column="eventName" sort={params} onSort={setParams}>Event</SortHeader>
              <th className="px-4 py-3 text-left font-medium">PIC</th>
              <SortHeader column="dispatchedAt" sort={params} onSort={setParams}>Dispatched</SortHeader>
              <SortHeader column="expectedReturnDate" sort={params} onSort={setParams}>Planned return</SortHeader>
              <th className="px-4 py-3 text-left font-medium">Status</th>
              {canManage && <th className="px-4 py-3 text-right font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b">
                  {Array.from({ length: canManage ? 8 : 7 }).map((_, j) => (
                    <td key={j} className="px-4 py-3">
                      <Skeleton className="h-4 w-20" />
                    </td>
                  ))}
                </tr>
              ))
            ) : loans.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 8 : 7} className="px-4 py-8 text-center text-muted-foreground">
                  No show loans found for this filter.
                </td>
              </tr>
            ) : (
              loans.map((loan) => (
                <tr key={loan.id} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/sms/units/${loan.unitId}`}
                      className="font-mono font-medium text-primary hover:underline"
                    >
                      {loan.unit.vin}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {loan.unit.variant.modelName} · {loan.unit.variant.variantName} · {loan.unit.variant.color}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{loan.eventName}</div>
                    <div className="text-xs text-muted-foreground">{loan.eventLocation}</div>
                  </td>
                  <td className="px-4 py-3">{loan.pic?.name ?? "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(loan.dispatchedAt)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(loan.expectedReturnDate)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      {loan.overdue && loan.daysOverdue > 0 ? (
                        <OverdueBadge days={loan.daysOverdue} />
                      ) : (
                        <ShowLoanStatusBadge status={loan.status} />
                      )}
                      {loan.returnedAt && (
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(loan.returnedAt)}
                        </span>
                      )}
                    </div>
                  </td>
                  {canManage && (
                    <td className="px-4 py-3 text-right">
                      {!loan.returnedAt && (
                        <button
                          type="button"
                          onClick={() => setReturnDialog(loan)}
                          className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent"
                        >
                          Record return
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ListPagination meta={meta} onPage={(page) => setParams({ page })} />

      {/* Return dialog */}
      {returnDialog && (
        <ReturnShowUnitDialog
          loanId={returnDialog.id}
          unitVin={returnDialog.unit.vin}
          onClose={() => setReturnDialog(null)}
          onSuccess={handleReturnSuccess}
        />
      )}
    </div>
  );
}

// ── Page wrapper (Suspense for useSearchParams) ────────────────────────

export default function ShowUnitsPage() {
  return (
    <Suspense>
      <ShowUnitsInner />
    </Suspense>
  );
}
