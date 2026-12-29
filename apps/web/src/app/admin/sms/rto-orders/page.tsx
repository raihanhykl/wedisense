"use client";

/**
 * Everything about rent-to-own customers in one place: units waiting to be
 * collected, running contracts, returned units whose contract is still open,
 * and finished contracts.
 */

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGetPaginated, type PaginationMeta } from "@/lib/api";
import { smsErrorMessage } from "@/lib/sms/client";
import { formatBusinessDate, formatDate, variantLabel, RTO_OUTCOME_LABEL } from "@/lib/sms/labels";
import { useShowroom, ShowroomSwitcher } from "@/components/sms/showroom-context";
import { HandoverRtoDialog } from "@/components/sms/rto/handover-rto-dialog";
import { ChangePickupDateDialog } from "@/components/sms/rto/change-pickup-date-dialog";
import { CancelLineDialog } from "@/components/sms/orders/cancel-line-dialog";
import type { RtoBookingRow, RtoContractListItem } from "@/lib/sms/rto-types";

// ── Tabs ───────────────────────────────────────────────────────────────

const TABS = ["waiting", "active", "awaiting-closure", "closed"] as const;
type TabKey = (typeof TABS)[number];
type ContractTab = Exclude<TabKey, "waiting">;

const TAB_LABEL: Record<TabKey, string> = {
  waiting: "Waiting for pickup",
  active: "Active",
  "awaiting-closure": "Awaiting closure",
  closed: "Closed",
};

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

type ListData =
  | { tab: "waiting"; rows: RtoBookingRow[]; meta: PaginationMeta }
  | { tab: ContractTab; rows: RtoContractListItem[]; meta: PaginationMeta };

type DialogState = { kind: "handover" | "change-date" | "cancel"; booking: RtoBookingRow };

function contractVariant(row: RtoContractListItem): string {
  const { modelName, variantName, color } = row.unit.variant;
  return `${modelName} · ${variantName} · ${color}`;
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
}: {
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
              <th className="px-4 py-3 text-left font-medium">Planned pickup</th>
              <th className="px-4 py-3 text-left font-medium">Customer</th>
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

function ContractList({ tab, rows }: { tab: ContractTab; rows: RtoContractListItem[] }) {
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
              <th className="px-4 py-3 text-left font-medium">Contract</th>
              <th className="px-4 py-3 text-left font-medium">Customer</th>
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
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlTab = searchParams.get("tab");
  const [tab, setTab] = useState<TabKey>(TABS.find((t) => t === urlTab) ?? "waiting");
  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const [search, setSearch] = useState(searchInput.trim());
  const [page, setPage] = useState(1);

  const [list, setList] = useState<ListData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const showroomId = showroom?.id;

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // A page number only makes sense for the list it was chosen on.
  useEffect(() => {
    setPage(1);
  }, [search, showroomId]);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (tab !== "waiting") qs.set("tab", tab);
    if (search) qs.set("search", search);
    const query = qs.toString();
    router.replace(query ? `?${query}` : "/admin/sms/rto-orders", { scroll: false });
  }, [router, tab, search]);

  useEffect(() => {
    if (!showroomId) return;
    // Ignore an answer that arrives after the tab or search has moved on.
    let stale = false;
    setError(null);
    const params = { showroomId, search: search || undefined, page, limit: 20 };
    void (async () => {
      try {
        if (tab === "waiting") {
          const res = await apiGetPaginated<RtoBookingRow[]>("/api/sms/rto-bookings", params);
          if (!stale) setList({ tab, rows: res.data, meta: res.meta });
        } else {
          const res = await apiGetPaginated<RtoContractListItem[]>("/api/sms/rto-contracts", {
            ...params,
            status: CONTRACT_STATUS[tab],
          });
          if (!stale) setList({ tab, rows: res.data, meta: res.meta });
        }
      } catch (err) {
        if (stale) return;
        setList(null);
        setError(smsErrorMessage(err, "Failed to load RTO orders."));
      }
    })();
    return () => {
      stale = true;
    };
  }, [showroomId, tab, search, page, reloadKey]);

  const canManageAt = useCallback(
    (id: string) => canAt("sms-rto:manage", id),
    [canAt],
  );

  if (!showroom) return null;

  const handleTabChange = (next: TabKey) => {
    setTab(next);
    setPage(1);
  };

  const handleSuccess = () => {
    setDialog(null);
    setReloadKey((k) => k + 1);
  };

  // Rows of another tab are never shown under this tab's heading.
  const shown = list?.tab === tab ? list : null;

  return (
    <div className="p-4 md:p-6" data-tour="sms-rto-orders-page">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">RTO Orders</h1>
            <ShowroomSwitcher />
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

      <div className="mb-4 flex overflow-x-auto rounded-lg border bg-card">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => handleTabChange(key)}
            aria-pressed={tab === key}
            className={`whitespace-nowrap px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === key
                ? "border-b-2 border-primary text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {TAB_LABEL[key]}
          </button>
        ))}
      </div>

      <input
        type="search"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        placeholder={tab === "waiting" ? "Search customer or VIN" : "Search customer, VIN or contract number"}
        aria-label="Search RTO orders"
        maxLength={255}
        className="mb-4 w-full max-w-md rounded-md border bg-background px-3 py-2 text-sm"
      />

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : !shown ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      ) : shown.rows.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
          {search ? `Nothing matches “${search}” here.` : EMPTY_TEXT[tab]}
        </div>
      ) : shown.tab === "waiting" ? (
        <BookingList rows={shown.rows} canManageAt={canManageAt} onOpen={setDialog} />
      ) : (
        <ContractList tab={shown.tab} rows={shown.rows} />
      )}

      {shown && shown.meta.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            Page {page} of {shown.meta.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-md border px-3 py-1.5 hover:bg-accent disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= shown.meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-md border px-3 py-1.5 hover:bg-accent disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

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
