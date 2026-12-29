"use client";

import { Suspense, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatBusinessDate, formatDate } from "@/lib/sms/labels";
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
import { ShipmentProgressBar } from "@/components/sms/shipment-progress-bar";
import { SMS_PERMISSIONS } from "@wedisense/shared";
import type { ShipmentListItem } from "@/lib/sms/shipments-types";

type ShipmentState = "open" | "complete" | "all";

const STATE_TABS: { value: ShipmentState; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "complete", label: "Complete" },
  { value: "all", label: "All" },
];

const DEFAULTS = {
  state: "open",
  search: "",
  dateFrom: "",
  dateTo: "",
  sortBy: "createdAt",
  sortOrder: "desc",
  page: "1",
};

const SORT_CHOICES: SortChoice[] = [
  { label: "Newest first", sortBy: "createdAt", sortOrder: "desc" },
  { label: "Oldest first", sortBy: "createdAt", sortOrder: "asc" },
  { label: "Dispatched, latest first", sortBy: "dispatchDate", sortOrder: "desc" },
  { label: "Dispatched, earliest first", sortBy: "dispatchDate", sortOrder: "asc" },
  { label: "Batch, A–Z", sortBy: "batchNumber", sortOrder: "asc" },
  { label: "Batch, Z–A", sortBy: "batchNumber", sortOrder: "desc" },
];

function ShipmentsInner() {
  const { showroom, can } = useShowroom();
  const router = useRouter();
  const { params, setParams } = useListParams(DEFAULTS);
  const state = STATE_TABS.find((t) => t.value === params.state)?.value ?? "open";
  const { search, dateFrom, dateTo } = params;
  const isFiltered = Boolean(search || dateFrom || dateTo);

  const { rows: shipments, meta, loading, isUpdating, error } = useSmsList<ShipmentListItem>(
    "/api/sms/shipments",
    { ...params, state, destinationLocationId: showroom?.id },
    { scope: `${showroom?.id}:${state}`, errorText: "Failed to load shipments." },
  );
  useOnShowroomChange(
    showroom?.id,
    useCallback(() => setParams({}), [setParams]),
  );

  const canImport = can(SMS_PERMISSIONS.RECEIVING_MANAGE);

  return (
    <div className="p-4 md:p-6" data-tour="sms-shipments-page">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight">Shipments</h1>
        </div>
        {canImport && (
          <Link
            href="/admin/sms/shipments/import"
            data-tour="sms-import-manifest"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Import manifest
          </Link>
        )}
      </div>

      <ListTabs
        label="Shipment state"
        tabs={STATE_TABS}
        value={state}
        onChange={(value) => setParams({ state: value })}
      />
      <ListToolbar
        search={search}
        onSearch={(value) => setParams({ search: value })}
        searchPlaceholder="Search batch or delivery note"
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
            <div key={i} className="h-20 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && shipments.length === 0 && (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-sm font-medium">No shipments found</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {isFiltered
              ? "No shipments match these filters."
              : state === "open"
                ? "No open shipments for this showroom. Import a manifest to start receiving."
                : "No shipments for this showroom yet."}
          </p>
          {canImport && state === "open" && !isFiltered && (
            <Link
              href="/admin/sms/shipments/import"
              className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Import manifest
            </Link>
          )}
        </div>
      )}

      {/* Table — desktop */}
      {!loading && shipments.length > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <SortHeader column="batchNumber" sort={params} onSort={setParams}>Batch</SortHeader>
                  <th className="px-4 py-3 text-left font-medium">Delivery note</th>
                  <SortHeader column="dispatchDate" sort={params} onSort={setParams}>Dispatched</SortHeader>
                  <SortHeader column="createdAt" sort={params} onSort={setParams}>Created</SortHeader>
                  <th className="px-4 py-3 text-left font-medium min-w-[200px]">Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shipments.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => router.push(`/admin/sms/shipments/${s.id}`)}
                    className="cursor-pointer hover:bg-muted/30 transition-colors"
                  >
                    <td className="px-4 py-3 font-medium">{s.batchNumber}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {s.deliveryNoteNumber || "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatBusinessDate(s.dispatchDate)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatDate(s.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <ShipmentProgressBar counts={s.counts} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards — mobile */}
          <div className="space-y-3 md:hidden">
            {shipments.map((s) => (
              <Link
                key={s.id}
                href={`/admin/sms/shipments/${s.id}`}
                className="block rounded-lg border bg-card p-4 hover:bg-muted/30 transition-colors"
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <span className="font-medium">{s.batchNumber}</span>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {formatDate(s.createdAt)}
                  </span>
                </div>
                {s.deliveryNoteNumber && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    DN: {s.deliveryNoteNumber}
                  </p>
                )}
                {s.dispatchDate && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    Dispatched: {formatBusinessDate(s.dispatchDate)}
                  </p>
                )}
                <ShipmentProgressBar counts={s.counts} />
              </Link>
            ))}
          </div>

          <ListPagination meta={meta} onPage={(page) => setParams({ page })} />
        </>
      )}
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4 md:p-6">
          <div className="mb-4 h-8 w-48 animate-pulse rounded bg-muted" />
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        </div>
      }
    >
      <ShipmentsInner />
    </Suspense>
  );
}
