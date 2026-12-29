"use client";

import { Suspense, useCallback, useState } from "react";
import Link from "next/link";
import { formatDateTime, INSPECTION_REASON_LABEL, INSPECTION_RESULT_LABEL } from "@/lib/sms/labels";
import { DateRangePicker } from "@/components/ui/date-picker";
import { SelectField } from "@/components/ui/select-field";
import {
  ListPagination,
  ListTabs,
  ListToolbar,
  SortHeader,
  filterWidth,
  type SortChoice,
} from "@/components/sms/list-controls";
import { useShowroom } from "@/components/sms/showroom-context";
import { useListParams } from "@/hooks/use-list-params";
import { useOnShowroomChange, useSmsList } from "@/hooks/use-sms-list";
import { InspectionQueueResultDialog } from "@/components/sms/inspection-queue-result-dialog";
import { SMS_PERMISSIONS } from "@wedisense/shared";
import { cn } from "@/lib/utils";
import type { InspectionRow } from "@/lib/sms/shipments-types";

type ResultFilter = "PENDING" | "PASSED" | "FAILED" | "ALL";

const RESULT_FILTER_TABS: Array<{ value: ResultFilter; label: string }> = [
  { value: "PENDING", label: "Pending" },
  { value: "PASSED", label: "Passed" },
  { value: "FAILED", label: "Failed" },
  { value: "ALL", label: "All" },
];

const RESULT_STYLE: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  PASSED: "bg-emerald-100 text-emerald-800",
  FAILED: "bg-red-100 text-red-800",
};

const DEFAULTS = {
  result: "PENDING",
  search: "",
  reason: "",
  dateFrom: "",
  dateTo: "",
  sortBy: "createdAt",
  sortOrder: "desc",
  page: "1",
};

const SORT_CHOICES: SortChoice[] = [
  { label: "Opened, newest first", sortBy: "createdAt", sortOrder: "desc" },
  { label: "Opened, oldest first", sortBy: "createdAt", sortOrder: "asc" },
  { label: "VIN, A–Z", sortBy: "vin", sortOrder: "asc" },
  { label: "VIN, Z–A", sortBy: "vin", sortOrder: "desc" },
];

function InspectionsInner() {
  const { showroom, can } = useShowroom();
  const { params, setParams } = useListParams(DEFAULTS);
  const resultFilter =
    RESULT_FILTER_TABS.find((t) => t.value === params.result)?.value ?? "PENDING";
  const { search, reason, dateFrom, dateTo } = params;
  const isFiltered = Boolean(search || reason || dateFrom || dateTo);

  const { rows: inspections, meta, loading, isUpdating, error, reload } = useSmsList<InspectionRow>(
    "/api/sms/inspections",
    {
      ...params,
      result: resultFilter === "ALL" ? undefined : resultFilter,
      showroomId: showroom?.id,
    },
    { scope: `${showroom?.id}:${resultFilter}`, errorText: "Failed to load inspections." },
  );
  useOnShowroomChange(
    showroom?.id,
    useCallback(() => setParams({}), [setParams]),
  );

  const [recordDialog, setRecordDialog] = useState<InspectionRow | null>(null);

  const canManage = can(SMS_PERMISSIONS.INSPECTIONS_MANAGE);

  const handleResultSaved = () => {
    setRecordDialog(null);
    reload();
  };

  return (
    <div className="p-4 md:p-6" data-tour="sms-inspections-page">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight">Inspections</h1>
        </div>
      </div>

      <ListTabs
        label="Inspection result"
        tabs={RESULT_FILTER_TABS}
        value={resultFilter}
        onChange={(value) => setParams({ result: value })}
      />
      <ListToolbar
        search={search}
        onSearch={(value) => setParams({ search: value })}
        searchPlaceholder="Search VIN"
        busy={isUpdating}
        activeCount={[search, reason, dateFrom || dateTo].filter(Boolean).length}
        onClear={() => setParams({ search: "", reason: "", dateFrom: "", dateTo: "" })}
        sort={params}
        sortChoices={SORT_CHOICES}
        onSort={setParams}
      >
        <SelectField
          value={reason}
          onValueChange={(value) => setParams({ reason: value })}
          options={[
            { value: "", label: "All reasons" },
            ...Object.entries(INSPECTION_REASON_LABEL).map(([value, label]) => ({ value, label })),
          ]}
          aria-label="Reason"
          className={filterWidth}
        />
        <DateRangePicker
          label="Opened"
          value={{ from: dateFrom, to: dateTo }}
          onValueChange={({ from, to }) => setParams({ dateFrom: from, dateTo: to })}
          className="md:w-72"
        />
      </ListToolbar>

      {/* Error */}
      {error && (
        <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && inspections.length === 0 && (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-sm font-medium">No inspections</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {resultFilter === "PENDING" && !isFiltered
              ? "No units are currently pending inspection at this showroom."
              : "No inspections match the selected filter."}
          </p>
        </div>
      )}

      {/* Table — desktop */}
      {!loading && inspections.length > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <SortHeader column="vin" sort={params} onSort={setParams}>VIN</SortHeader>
                  <th className="px-4 py-3 text-left font-medium">Variant</th>
                  <th className="px-4 py-3 text-left font-medium">Reason</th>
                  <th className="px-4 py-3 text-left font-medium">Result</th>
                  <th className="px-4 py-3 text-left font-medium">Condition</th>
                  <SortHeader column="createdAt" sort={params} onSort={setParams}>Opened</SortHeader>
                  <th className="px-4 py-3 text-left font-medium">Inspector</th>
                  {canManage && <th className="px-4 py-3 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {inspections.map((insp) => (
                  <tr key={insp.id}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/sms/units/${insp.unitId}`}
                        className="font-mono text-sm text-primary hover:underline break-all"
                      >
                        {insp.unit.vin}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {insp.unit.variant.modelName} · {insp.unit.variant.variantName} · {insp.unit.variant.color}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {INSPECTION_REASON_LABEL[insp.reason] ?? insp.reason}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                          RESULT_STYLE[insp.result] ?? "bg-slate-100 text-slate-700",
                        )}
                      >
                        {INSPECTION_RESULT_LABEL[insp.result] ?? insp.result}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {insp.condition ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {formatDateTime(insp.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {insp.inspector?.name ?? "—"}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        {insp.result === "PENDING" && (
                          <button
                            type="button"
                            data-tour="sms-inspection-record"
                            onClick={() => setRecordDialog(insp)}
                            className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent min-h-[36px]"
                          >
                            Record result
                          </button>
                        )}
                        {insp.result !== "PENDING" && (
                          <Link
                            href={`/admin/sms/units/${insp.unitId}`}
                            className="text-xs text-primary hover:underline"
                          >
                            View unit
                          </Link>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards — mobile */}
          <div className="space-y-3 md:hidden">
            {inspections.map((insp) => (
              <div key={insp.id} className="rounded-lg border bg-card p-4">
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link
                      href={`/admin/sms/units/${insp.unitId}`}
                      className="font-mono text-sm font-medium text-primary hover:underline break-all"
                    >
                      {insp.unit.vin}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {insp.unit.variant.modelName} · {insp.unit.variant.variantName} · {insp.unit.variant.color}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                      RESULT_STYLE[insp.result] ?? "bg-slate-100 text-slate-700",
                    )}
                  >
                    {INSPECTION_RESULT_LABEL[insp.result] ?? insp.result}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>{INSPECTION_REASON_LABEL[insp.reason] ?? insp.reason}</span>
                  {insp.condition && <span>{insp.condition}</span>}
                  {insp.inspector && <span>{insp.inspector.name}</span>}
                  <span>{formatDateTime(insp.createdAt)}</span>
                </div>
                {canManage && insp.result === "PENDING" && (
                  <button
                    type="button"
                    data-tour="sms-inspection-record-mobile"
                    onClick={() => setRecordDialog(insp)}
                    className="mt-3 w-full rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent min-h-[36px]"
                  >
                    Record result
                  </button>
                )}
                {insp.result !== "PENDING" && (
                  <Link
                    href={`/admin/sms/units/${insp.unitId}`}
                    className="mt-2 block text-xs text-primary hover:underline"
                  >
                    View unit →
                  </Link>
                )}
              </div>
            ))}
          </div>

          <ListPagination meta={meta} onPage={(page) => setParams({ page })} />
        </>
      )}

      {/* Record result dialog */}
      {recordDialog && (
        <InspectionQueueResultDialog
          inspection={recordDialog}
          onClose={() => setRecordDialog(null)}
          onSuccess={handleResultSaved}
        />
      )}
    </div>
  );
}

export default function InspectionsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4 md:p-6">
          <div className="mb-4 h-8 w-48 animate-pulse rounded bg-muted" />
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        </div>
      }
    >
      <InspectionsInner />
    </Suspense>
  );
}
