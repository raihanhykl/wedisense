"use client";

import { Suspense, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatDateTime } from "@/lib/sms/labels";
import { DateRangePicker } from "@/components/ui/date-picker";
import {
  ListPagination,
  ListTabs,
  ListToolbar,
  SalesFilter,
  SortHeader,
  type SortChoice,
} from "@/components/sms/list-controls";
import { useShowroom } from "@/components/sms/showroom-context";
import { useListParams } from "@/hooks/use-list-params";
import { useOnShowroomChange, useSmsList } from "@/hooks/use-sms-list";
import type { OrderListRow } from "@/lib/sms/orders-types";

type StatusFilter = "open" | "all";

function summarySentence(summary: OrderListRow["summary"]): string {
  const { total, booked, sold, pickedUp, cancelled } = summary;
  if (total === 0) return "No units";
  const parts: string[] = [];
  if (booked > 0) parts.push(`${booked} booked`);
  if (sold > 0) parts.push(`${sold} sold`);
  if (pickedUp > 0) parts.push(`${pickedUp} of ${total - cancelled} picked up`);
  if (cancelled > 0) parts.push(`${cancelled} cancelled`);
  return parts.length > 0 ? `${total} unit${total !== 1 ? "s" : ""}: ${parts.join(", ")}` : `${total} unit${total !== 1 ? "s" : ""}`;
}

function summaryChips(summary: OrderListRow["summary"]) {
  const { total, booked, sold, pickedUp, cancelled } = summary;
  return (
    <div className="flex flex-wrap gap-1 text-xs">
      {booked > 0 && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">{booked} booked</span>
      )}
      {sold > 0 && (
        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-orange-800">{sold} sold</span>
      )}
      {pickedUp > 0 && (
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
          {pickedUp} of {total - cancelled} picked up
        </span>
      )}
      {cancelled > 0 && (
        <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-700">{cancelled} cancelled</span>
      )}
    </div>
  );
}

// ── Inner component ────────────────────────────────────────────────────

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: "open", label: "Open" },
  { value: "all", label: "All" },
];

const DEFAULTS = {
  status: "open",
  search: "",
  salesUserId: "",
  dateFrom: "",
  dateTo: "",
  sortBy: "createdAt",
  sortOrder: "desc",
  page: "1",
};

const SORT_CHOICES: SortChoice[] = [
  { label: "Newest first", sortBy: "createdAt", sortOrder: "desc" },
  { label: "Oldest first", sortBy: "createdAt", sortOrder: "asc" },
  { label: "SPK, A–Z", sortBy: "spkNumber", sortOrder: "asc" },
  { label: "SPK, Z–A", sortBy: "spkNumber", sortOrder: "desc" },
  { label: "Customer, A–Z", sortBy: "customerName", sortOrder: "asc" },
  { label: "Customer, Z–A", sortBy: "customerName", sortOrder: "desc" },
];

function OrderListInner() {
  const { showroom, can } = useShowroom();
  const router = useRouter();
  const { params, setParams } = useListParams(DEFAULTS);
  const status: StatusFilter = params.status === "all" ? "all" : "open";
  const { search, salesUserId, dateFrom, dateTo } = params;

  const { rows: orders, meta, loading, isUpdating, error } = useSmsList<OrderListRow>(
    "/api/sms/orders",
    { ...params, status, showroomId: showroom?.id },
    { scope: `${showroom?.id}:${status}`, errorText: "Failed to load orders." },
  );
  useOnShowroomChange(
    showroom?.id,
    useCallback(() => setParams({}), [setParams]),
  );

  if (!showroom) return null;

  return (
    <div className="p-4 md:p-6" data-tour="sms-orders-list">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Orders (SPK)</h1>
          </div>
          {!loading && (
            <p className="mt-1 text-sm text-muted-foreground">
              {meta.total} SPK{meta.total !== 1 ? "s" : ""}
            </p>
          )}
        </div>
        {can("sms-orders:manage") && (
          <Link
            href="/admin/sms/orders/new"
            data-tour="sms-orders-new"
            className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            New SPK
          </Link>
        )}
      </div>

      <ListTabs
        label="Order status"
        tabs={STATUS_TABS}
        value={status}
        onChange={(value) => setParams({ status: value })}
      />
      <ListToolbar
        search={search}
        onSearch={(value) => setParams({ search: value })}
        searchPlaceholder="Search SPK, customer or VIN"
        searchTour="sms-orders-search"
        busy={isUpdating}
        activeCount={[search, salesUserId, dateFrom || dateTo].filter(Boolean).length}
        onClear={() => setParams({ search: "", salesUserId: "", dateFrom: "", dateTo: "" })}
        sort={params}
        sortChoices={SORT_CHOICES}
        onSort={setParams}
      >
        <SalesFilter value={salesUserId} onChange={(id) => setParams({ salesUserId: id })} />
        <DateRangePicker
          label="Created"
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
      <div className="space-y-2 md:hidden">
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)
        ) : orders.length === 0 ? (
          <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
            No orders match the current filters.
          </div>
        ) : (
          orders.map((order) => (
            <Link
              key={order.id}
              href={`/admin/sms/orders/${order.id}`}
              className="block rounded-lg border bg-card p-3 hover:border-primary/40 hover:bg-accent/30"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-sm font-semibold">{order.spkNumber}</span>
                <span className="text-xs text-muted-foreground">{formatDate(order.createdAt)}</span>
              </div>
              <div className="mt-1 text-sm font-medium">{order.customerName}</div>
              {order.sales && (
                <div className="mt-0.5 text-xs text-muted-foreground">Sales: {order.sales.name}</div>
              )}
              <div className="mt-2">{summaryChips(order.summary)}</div>
            </Link>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <table className="w-full min-w-[700px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <SortHeader column="spkNumber" sort={params} onSort={setParams}>SPK</SortHeader>
              <SortHeader column="customerName" sort={params} onSort={setParams}>Customer</SortHeader>
              <th className="px-4 py-3 text-left font-medium">Sales</th>
              <th className="px-4 py-3 text-left font-medium">Units</th>
              <SortHeader column="createdAt" sort={params} onSort={setParams}>Created</SortHeader>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-b">
                  {Array.from({ length: 5 }).map((__, j) => (
                    <td key={j} className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                  ))}
                </tr>
              ))
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  No orders match the current filters.
                </td>
              </tr>
            ) : (
              orders.map((order) => (
                <tr
                  key={order.id}
                  className="cursor-pointer border-b last:border-b-0 hover:bg-muted/30"
                  onClick={() => router.push(`/admin/sms/orders/${order.id}`)}
                >
                  <td className="px-4 py-3">
                    <span className="font-mono font-semibold">{order.spkNumber}</span>
                  </td>
                  <td className="px-4 py-3">{order.customerName}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {order.sales?.name ?? <span className="italic">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-xs text-muted-foreground">{summarySentence(order.summary)}</div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatDateTime(order.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ListPagination meta={meta} onPage={(page) => setParams({ page })} />
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4 md:p-6">
          <Skeleton className="mb-4 h-8 w-48" />
          <Skeleton className="mb-4 h-10 w-full" />
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))}
          </div>
        </div>
      }
    >
      <OrderListInner />
    </Suspense>
  );
}
