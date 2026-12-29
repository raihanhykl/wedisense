"use client";

/**
 * Everything about rent-to-own customers in one place: units waiting to be
 * collected, running contracts, returned units whose contract is still open,
 * and finished contracts.
 */

import { Suspense, useCallback, useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBusinessDate, formatDate, variantLabel, RTO_OUTCOME_LABEL } from "@/lib/sms/labels";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker } from "@/components/ui/date-picker";
import {
  ListPagination,
  ListTabs,
  ListToolbar,
  SalesFilter,
  SortHeader,
  type Sort,
  type SortChoice,
} from "@/components/sms/list-controls";
import { useShowroom } from "@/components/sms/showroom-context";
import { useListParams } from "@/hooks/use-list-params";
import { useOnShowroomChange, useSmsList } from "@/hooks/use-sms-list";
import { HandoverRtoDialog } from "@/components/sms/rto/handover-rto-dialog";
import { ChangePickupDateDialog } from "@/components/sms/rto/change-pickup-date-dialog";
import { CancelLineDialog } from "@/components/sms/orders/cancel-line-dialog";
import type { RtoBookingRow, RtoContractListItem } from "@/lib/sms/rto-types";

// ── Tabs ───────────────────────────────────────────────────────────────

const TABS = ["waiting", "active", "awaiting-closure", "closed"] as const;
type TabKey = (typeof TABS)[number];
type ContractTab = Exclude<TabKey, "waiting">;

const TAB_CHOICES: Array<{ value: TabKey; label: string }> = [
  { value: "waiting", label: "Waiting for pickup" },
  { value: "active", label: "Active" },
  { value: "awaiting-closure", label: "Awaiting closure" },
  { value: "closed", label: "Closed" },
];

const CONTRACT_STATUS: Record<ContractTab, string> = {
  active: "active",
  "awaiting-closure": "returned_open",
  closed: "closed",
};

const EMPTY_TEXT: Record<TabKey, string> = {
  waiting: "No RTO customers are waiting for pickup.",
  active: "No motorcycles are out on an RTO contract.",
  "awaiting-closure": "No returned motorcycles with an open contract.",
  closed: "No closed RTO contracts yet.",
};

type DialogState = { kind: "handover" | "change-date" | "cancel"; booking: RtoBookingRow };

function contractVariant(row: RtoContractListItem): string {
  const { modelName, variantName, color } = row.unit.variant;
  return `${modelName} · ${variantName} · ${color}`;
}

// ── Search, filters, sorting ───────────────────────────────────────────

/** The sort is "" for the tab's own default: the two lists sort by different columns. */
const DEFAULTS = {
  tab: "waiting",
  search: "",
  salesUserId: "",
  dateFrom: "",
  dateTo: "",
  overdue: "",
  sortBy: "",
  sortOrder: "",
  page: "1",
};

const CLEARED = { search: "", salesUserId: "", dateFrom: "", dateTo: "", overdue: "" };

const BOOKING_SORTS: SortChoice[] = [
  { label: "Pickup, soonest first", sortBy: "plannedHandoverDate", sortOrder: "asc" },
  { label: "Pickup, latest first", sortBy: "plannedHandoverDate", sortOrder: "desc" },
  { label: "Customer, A–Z", sortBy: "customerName", sortOrder: "asc" },
  { label: "Customer, Z–A", sortBy: "customerName", sortOrder: "desc" },
];

const CONTRACT_SORTS: SortChoice[] = [
  { label: "Newest first", sortBy: "createdAt", sortOrder: "desc" },
  { label: "Contract start, latest first", sortBy: "startDate", sortOrder: "desc" },
  { label: "Contract start, earliest first", sortBy: "startDate", sortOrder: "asc" },
  { label: "Customer, A–Z", sortBy: "customerName", sortOrder: "asc" },
  { label: "Customer, Z–A", sortBy: "customerName", sortOrder: "desc" },
  { label: "Contract number, A–Z", sortBy: "contractNumber", sortOrder: "asc" },
  { label: "Contract number, Z–A", sortBy: "contractNumber", sortOrder: "desc" },
];

interface SortProps {
  sort: Sort;
  onSort: (sort: Sort) => void;
}

// ── Waiting for pickup ─────────────────────────────────────────────────

function PlannedDate({ booking }: { booking: RtoBookingRow }) {
  if (!booking.plannedHandoverDate) {
    return <span className="text-amber-700">Not set</span>;
  }
  return (
    <span className="whitespace-nowrap">
      {formatBusinessDate(booking.plannedHandoverDate)}
      {booking.overdue && (
        <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
          Overdue
        </span>
      )}
    </span>
  );
}

function BookingActions({
  booking,
  onOpen,
}: {
  booking: RtoBookingRow;
  onOpen: (dialog: DialogState) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => onOpen({ kind: "handover", booking })}
        data-tour="sms-rto-hand-over"
        className="whitespace-nowrap rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
      >
        Hand over
      </button>
      <button
        type="button"
        onClick={() => onOpen({ kind: "change-date", booking })}
        className="whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent"
      >
        Change date
      </button>
      <button
        type="button"
        onClick={() => onOpen({ kind: "cancel", booking })}
        className="whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10"
      >
        Cancel
      </button>
    </div>
  );
}

function VinLink({ id, vin }: { id: string; vin: string }) {
  return (
    <Link
      href={`/admin/sms/units/${id}`}
      className="whitespace-nowrap font-mono font-medium text-primary hover:underline"
    >
      {vin}
    </Link>
  );
}

function BookingList({
  rows,
  canManageAt,
  onOpen,
  sort,
  onSort,
}: SortProps & {
  rows: RtoBookingRow[];
  canManageAt: (showroomId: string) => boolean;
  onOpen: (dialog: DialogState) => void;
}) {
  return (
    <>
      <div className="space-y-2 lg:hidden">
        {rows.map((row) => (
          <div key={row.id} className="rounded-lg border bg-card p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="min-w-0 break-words font-medium">{row.customerName}</span>
              <PlannedDate booking={row} />
            </div>
            <div className="mt-1">
              <VinLink id={row.unit.id} vin={row.unit.vin} />
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{variantLabel(row.unit.variant)}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              Sales: {row.sales?.name ?? "—"}
              {row.customerPhone && <> · {row.customerPhone}</>}
            </div>
            {canManageAt(row.showroom.id) && (
              <div className="mt-3">
                <BookingActions booking={row} onOpen={onOpen} />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-lg border bg-card lg:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <SortHeader column="plannedHandoverDate" sort={sort} onSort={onSort}>Planned pickup</SortHeader>
              <SortHeader column="customerName" sort={sort} onSort={onSort}>Customer</SortHeader>
              <th className="px-4 py-3 text-left font-medium">Unit</th>
              <th className="px-4 py-3 text-left font-medium">Sales</th>
              <th className="px-4 py-3 text-left font-medium">Booked</th>
              <th className="px-4 py-3 text-left font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="px-4 py-3"><PlannedDate booking={row} /></td>
                <td className="px-4 py-3">
                  <div className="font-medium">{row.customerName}</div>
                  {row.customerPhone && (
                    <div className="text-xs text-muted-foreground">{row.customerPhone}</div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <VinLink id={row.unit.id} vin={row.unit.vin} />
                  <div className="text-xs text-muted-foreground">{variantLabel(row.unit.variant)}</div>
                </td>
                <td className="px-4 py-3">{row.sales?.name ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3">{formatDate(row.bookedAt)}</td>
                <td className="px-4 py-3">
                  {canManageAt(row.showroom.id) && <BookingActions booking={row} onOpen={onOpen} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ── Contracts ──────────────────────────────────────────────────────────

function contractMilestone(tab: ContractTab, row: RtoContractListItem): { label: string; value: string } {
  switch (tab) {
    case "active":
      return {
        label: "Handed over",
        value: row.handoverAt ? formatDate(row.handoverAt) : formatBusinessDate(row.startDate),
      };
    case "awaiting-closure":
      return { label: "Returned", value: formatDate(row.returnedAt) };
    case "closed":
      return { label: "Closed", value: formatDate(row.closedAt) };
  }
}

const MILESTONE_HEADING: Record<ContractTab, string> = {
  active: "Handed over",
  "awaiting-closure": "Returned",
  closed: "Closed",
};

function Outcome({ row }: { row: RtoContractListItem }) {
  if (!row.outcome) return <>—</>;
  return <>{RTO_OUTCOME_LABEL[row.outcome] ?? row.outcome}</>;
}

function ContractList({
  tab,
  rows,
  sort,
  onSort,
}: SortProps & { tab: ContractTab; rows: RtoContractListItem[] }) {
  return (
    <>
      <div className="space-y-2 lg:hidden">
        {rows.map((row) => {
          const milestone = contractMilestone(tab, row);
          return (
            <div key={row.id} className="rounded-lg border bg-card p-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 break-all font-mono font-medium">{row.contractNumber}</span>
                <span className="text-xs text-muted-foreground">
                  {milestone.label} {milestone.value}
                </span>
              </div>
              <div className="mt-1 break-words">{row.customerName}</div>
              <div className="mt-1"><VinLink id={row.unit.id} vin={row.unit.vin} /></div>
              <div className="mt-1 text-xs text-muted-foreground">{contractVariant(row)}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Sales: {row.salesUser?.name ?? "—"}
              </div>
              {tab === "closed" && (
                <div className="mt-0.5 text-xs text-muted-foreground">
                  Outcome: <Outcome row={row} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto rounded-lg border bg-card lg:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <SortHeader column="contractNumber" sort={sort} onSort={onSort}>Contract</SortHeader>
              <SortHeader column="customerName" sort={sort} onSort={onSort}>Customer</SortHeader>
              <th className="px-4 py-3 text-left font-medium">Unit</th>
              <th className="px-4 py-3 text-left font-medium">Sales</th>
              <th className="px-4 py-3 text-left font-medium">{MILESTONE_HEADING[tab]}</th>
              {tab === "closed" && <th className="px-4 py-3 text-left font-medium">Outcome</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="px-4 py-3 font-mono font-medium">{row.contractNumber}</td>
                <td className="px-4 py-3">{row.customerName}</td>
                <td className="px-4 py-3">
                  <VinLink id={row.unit.id} vin={row.unit.vin} />
                  <div className="text-xs text-muted-foreground">{contractVariant(row)}</div>
                </td>
                <td className="px-4 py-3">{row.salesUser?.name ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3">{contractMilestone(tab, row).value}</td>
                {tab === "closed" && (
                  <td className="px-4 py-3"><Outcome row={row} /></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ── Page ───────────────────────────────────────────────────────────────

function RtoOrdersInner() {
  const { showroom, can, canAt } = useShowroom();
  const { params, setParams } = useListParams(DEFAULTS);
  const tab = TABS.find((t) => t === params.tab) ?? "waiting";
  const isWaiting = tab === "waiting";
  const { search, salesUserId, dateFrom, dateTo, overdue, page } = params;

  const sorts = isWaiting ? BOOKING_SORTS : CONTRACT_SORTS;
  const sort: Sort =
    sorts.find((s) => s.sortBy === params.sortBy && s.sortOrder === params.sortOrder) ??
    (sorts[0] as SortChoice);

  const [dialog, setDialog] = useState<DialogState | null>(null);

  const query = {
    showroomId: showroom?.id,
    search,
    salesUserId,
    dateFrom,
    dateTo,
    sortBy: sort.sortBy,
    sortOrder: sort.sortOrder,
    page,
  };
  const options = {
    scope: `${showroom?.id}:${tab}`,
    errorText: "Failed to load RTO orders.",
  };
  const bookings = useSmsList<RtoBookingRow>(
    "/api/sms/rto-bookings",
    { ...query, overdue },
    { ...options, enabled: isWaiting },
  );
  const contracts = useSmsList<RtoContractListItem>(
    "/api/sms/rto-contracts",
    { ...query, status: isWaiting ? undefined : CONTRACT_STATUS[tab] },
    { ...options, enabled: !isWaiting },
  );
  const { rows, meta, loading, isUpdating, error } = isWaiting ? bookings : contracts;
  useOnShowroomChange(
    showroom?.id,
    useCallback(() => setParams({}), [setParams]),
  );

  const canManageAt = useCallback(
    (id: string) => canAt("sms-rto:manage", id),
    [canAt],
  );

  if (!showroom) return null;

  const handleSuccess = () => {
    setDialog(null);
    bookings.reload();
  };

  const activeCount = [search, salesUserId, dateFrom || dateTo, isWaiting && overdue].filter(
    Boolean,
  ).length;

  return (
    <div className="p-4 md:p-6" data-tour="sms-rto-orders-page">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">RTO Orders</h1>
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Rent-to-own bookings and contracts
          </p>
        </div>
        {can("sms-rto:manage") && (
          <Link
            href="/admin/sms/rto-orders/new"
            data-tour="sms-rto-booking-new"
            className="inline-flex h-9 items-center whitespace-nowrap rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            New RTO booking
          </Link>
        )}
      </div>

      <ListTabs
        label="RTO orders"
        tabs={TAB_CHOICES}
        value={tab}
        // Dates and sorting mean something else on another tab.
        onChange={(value) =>
          setParams({ tab: value, dateFrom: "", dateTo: "", overdue: "", sortBy: "", sortOrder: "" })
        }
      />
      <ListToolbar
        search={search}
        onSearch={(value) => setParams({ search: value })}
        searchPlaceholder={
          isWaiting ? "Search customer or VIN" : "Search customer, VIN or contract number"
        }
        busy={isUpdating}
        activeCount={activeCount}
        onClear={() => setParams(CLEARED)}
        sort={sort}
        sortChoices={sorts}
        onSort={setParams}
      >
        <SalesFilter value={salesUserId} onChange={(id) => setParams({ salesUserId: id })} />
        <DateRangePicker
          label={isWaiting ? "Planned pickup" : "Contract start"}
          future={isWaiting}
          value={{ from: dateFrom, to: dateTo }}
          onValueChange={({ from, to }) => setParams({ dateFrom: from, dateTo: to })}
          className="md:w-80"
        />
        {isWaiting && (
          <label className="flex h-[38px] cursor-pointer items-center gap-2 rounded-md border px-3 text-sm shadow-sm">
            <Checkbox
              checked={overdue === "true"}
              onCheckedChange={(checked) => setParams({ overdue: checked ? "true" : "" })}
            />
            Overdue only
          </label>
        )}
      </ListToolbar>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
          {activeCount > 0 ? "Nothing matches these filters." : EMPTY_TEXT[tab]}
        </div>
      ) : isWaiting ? (
        <BookingList
          rows={bookings.rows}
          canManageAt={canManageAt}
          onOpen={setDialog}
          sort={sort}
          onSort={setParams}
        />
      ) : (
        <ContractList tab={tab} rows={contracts.rows} sort={sort} onSort={setParams} />
      )}

      <ListPagination meta={meta} onPage={(value) => setParams({ page: value })} />

      {dialog?.kind === "handover" && (
        <HandoverRtoDialog
          unitId={dialog.booking.unit.id}
          unitVin={dialog.booking.unit.vin}
          booking={{
            customerName: dialog.booking.customerName,
            customerPhone: dialog.booking.customerPhone,
            salesUserId: dialog.booking.sales?.id ?? null,
            salesName: dialog.booking.sales?.name ?? null,
          }}
          onClose={() => setDialog(null)}
          onSuccess={handleSuccess}
        />
      )}
      {dialog?.kind === "change-date" && (
        <ChangePickupDateDialog
          bookingId={dialog.booking.id}
          vin={dialog.booking.unit.vin}
          customerName={dialog.booking.customerName}
          currentDate={dialog.booking.plannedHandoverDate}
          onClose={() => setDialog(null)}
          onSuccess={handleSuccess}
        />
      )}
      {dialog?.kind === "cancel" && (
        <CancelLineDialog
          url={`/api/sms/rto-bookings/${dialog.booking.id}/cancel`}
          vin={dialog.booking.unit.vin}
          onClose={() => setDialog(null)}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  );
}

export default function RtoOrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4 md:p-6">
          <Skeleton className="mb-4 h-8 w-48" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      }
    >
      <RtoOrdersInner />
    </Suspense>
  );
}
