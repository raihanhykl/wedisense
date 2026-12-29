"use client";

import { Suspense, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SelectField } from "@/components/ui/select-field";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGet } from "@/lib/api";
import { formatBusinessDate, variantLabel } from "@/lib/sms/labels";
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
import { UnitStatusBadge, ExRtoBadge } from "@/components/sms/unit-status-badge";
import type { UnitListRow, VehicleModelRow, VehicleVariantRow } from "@/lib/sms/types";

type UnitView =
  | "physical"
  | "ready"
  | "booked"
  | "sold_pending_pickup"
  | "inspection"
  | "custody"
  | "identity_mismatch"
  | "outside"
  | "all";

const VIEWS: { value: UnitView; label: string }[] = [
  { value: "physical", label: "Physical" },
  { value: "ready", label: "Ready" },
  { value: "booked", label: "Booked" },
  { value: "sold_pending_pickup", label: "Sold · awaiting pickup" },
  { value: "inspection", label: "Inspection" },
  { value: "custody", label: "In custody" },
  { value: "identity_mismatch", label: "Identity mismatch" },
  { value: "outside", label: "Outside" },
  { value: "all", label: "All" },
];

function isValidView(v: string | null): v is UnitView {
  return v !== null && VIEWS.some((x) => x.value === v);
}

// ── Inner component (uses useSearchParams) ────────────────────────────

const DEFAULTS = {
  view: "physical",
  search: "",
  modelId: "",
  variantId: "",
  wasRto: "",
  sortBy: "vin",
  sortOrder: "asc",
  page: "1",
};

const SORT_CHOICES: SortChoice[] = [
  { label: "VIN, A–Z", sortBy: "vin", sortOrder: "asc" },
  { label: "VIN, Z–A", sortBy: "vin", sortOrder: "desc" },
  { label: "Received, newest first", sortBy: "receivedAt", sortOrder: "desc" },
  { label: "Received, oldest first", sortBy: "receivedAt", sortOrder: "asc" },
  { label: "Status", sortBy: "status", sortOrder: "asc" },
  { label: "Status, reversed", sortBy: "status", sortOrder: "desc" },
];

function UnitListInner() {
  const { showroom } = useShowroom();
  const router = useRouter();
  const { params, setParams } = useListParams(DEFAULTS);
  const view: UnitView = isValidView(params.view) ? params.view : "physical";

  const { rows: units, meta, loading, isUpdating, error } = useSmsList<UnitListRow>(
    "/api/sms/units",
    { ...params, view, showroomId: showroom?.id },
    { scope: `${showroom?.id}:${view}`, errorText: "Failed to load units." },
  );
  useOnShowroomChange(
    showroom?.id,
    useCallback(() => setParams({}), [setParams]),
  );

  // Filter options. Without them the filters just offer "All".
  const { data: models = [] } = useQuery({
    queryKey: ["sms", "vehicle-models"],
    queryFn: () => apiGet<VehicleModelRow[]>("/api/sms/master/vehicle-models"),
  });
  const { data: variants = [] } = useQuery({
    queryKey: ["sms", "vehicle-variants"],
    queryFn: () => apiGet<VehicleVariantRow[]>("/api/sms/master/vehicle-variants"),
  });

  if (!showroom) return null;

  const variantOptions = variants.filter((v) => !params.modelId || v.modelId === params.modelId);
  const { search, modelId, variantId, wasRto } = params;
  const activeCount = [search, modelId, variantId, wasRto].filter(Boolean).length;

  return (
    <div className="p-4 md:p-6" data-tour="sms-unit-list">
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Units — {showroom.name}</h1>
        {!loading && (
          <p className="mt-1 text-sm text-muted-foreground">{meta.total} unit{meta.total !== 1 ? "s" : ""}</p>
        )}
      </div>

      <div className="hidden md:block">
        <ListTabs
          label="Unit status"
          tabs={VIEWS}
          value={view}
          onChange={(value) => setParams({ view: value })}
        />
      </div>
      <SelectField
        value={view}
        onValueChange={(value) => setParams({ view: value })}
        options={VIEWS}
        prefix="Show"
        aria-label="Unit status"
        className="mb-2 md:hidden"
      />

      <ListToolbar
        search={search}
        onSearch={(value) => setParams({ search: value })}
        searchPlaceholder="Search VIN, engine number or plate"
        searchTour="sms-unit-search"
        busy={isUpdating}
        activeCount={activeCount}
        onClear={() => setParams({ search: "", modelId: "", variantId: "", wasRto: "" })}
        sort={params}
        sortChoices={SORT_CHOICES}
        onSort={setParams}
      >
        <SelectField
          value={modelId}
          onValueChange={(value) => setParams({ modelId: value, variantId: "" })}
          options={[
            { value: "", label: "All models" },
            ...models.map((m) => ({ value: m.id, label: m.name })),
          ]}
          aria-label="Model"
          className={filterWidth}
        />
        <SelectField
          value={variantId}
          onValueChange={(value) => setParams({ variantId: value })}
          options={[
            { value: "", label: "All variants" },
            ...variantOptions.map((v) => ({
              value: v.id,
              label: modelId ? `${v.name} · ${v.color}` : variantLabel(v),
            })),
          ]}
          aria-label="Variant"
          className={filterWidth}
        />
        <SelectField
          value={wasRto}
          onValueChange={(value) => setParams({ wasRto: value })}
          options={[
            { value: "", label: "RTO history: any" },
            { value: "true", label: "Ex-RTO only" },
            { value: "false", label: "Never on RTO" },
          ]}
          aria-label="RTO history"
          className={filterWidth}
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
          Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-lg" />
          ))
        ) : units.length === 0 ? (
          <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
            No units match the current filters.
          </div>
        ) : (
          units.map((unit) => (
            <Link
              key={unit.id}
              href={`/admin/sms/units/${unit.id}`}
              className="block rounded-lg border bg-card p-3 hover:border-primary/40 hover:bg-accent/30"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-sm font-semibold tracking-tight">{unit.vin}</span>
                <UnitStatusBadge status={unit.status} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{variantLabel(unit.variant)}</div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                {unit.wasRto && <ExRtoBadge />}
                {unit.isOpeningBalance && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Opening balance</span>
                )}
                <span>{unit.physicalLocation?.name ?? "Not in a showroom"}</span>
              </div>
            </Link>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <table className="w-full min-w-[700px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <SortHeader column="vin" sort={params} onSort={setParams}>VIN</SortHeader>
              <th className="px-4 py-3 text-left font-medium">Variant</th>
              <SortHeader column="status" sort={params} onSort={setParams}>Status</SortHeader>
              <th className="px-4 py-3 text-left font-medium">Location</th>
              <th className="px-4 py-3 text-left font-medium">Responsible</th>
              <SortHeader column="receivedAt" sort={params} onSort={setParams}>Received</SortHeader>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-b">
                  {Array.from({ length: 6 }).map((__, j) => (
                    <td key={j} className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                  ))}
                </tr>
              ))
            ) : units.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No units match the current filters.
                </td>
              </tr>
            ) : (
              units.map((unit) => (
                <tr
                  key={unit.id}
                  className="cursor-pointer border-b last:border-b-0 hover:bg-muted/30"
                  onClick={() => router.push(`/admin/sms/units/${unit.id}`)}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold tracking-tight">{unit.vin}</span>
                      {unit.wasRto && <ExRtoBadge />}
                      {unit.isOpeningBalance && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Opening balance</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{variantLabel(unit.variant)}</td>
                  <td className="px-4 py-3">
                    <UnitStatusBadge status={unit.status} />
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {unit.physicalLocation?.name ?? <span className="italic">Not in a showroom</span>}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{unit.responsibleShowroom.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {unit.receivedAt ? formatBusinessDate(unit.receivedAt) : "—"}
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

// ── Page export with Suspense boundary ───────────────────────────────

export default function UnitsPage() {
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
      <UnitListInner />
    </Suspense>
  );
}
