"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { AuditAction, AuditLogFilters } from "@/types/admin";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { DateRangePicker, type DateRange } from "@/components/ui/date-picker";

const AUDIT_ACTIONS: AuditAction[] = [
  "CREATE",
  "UPDATE",
  "DELETE",
  "LOGIN",
  "LOGOUT",
  "EXPORT",
  "IMPORT",
  "PRINT",
  "APPROVE",
  "REJECT",
];

const KNOWN_RESOURCE_TYPES = [
  "Asset",
  "User",
  "Role",
  "OnboardingTour",
  "AssetCategory",
  "AssetMovement",
  "Report",
  "MaintenanceSchedule",
  "LabelTemplate",
  "UserTourProgress",
  "UserSavedView",
];

export interface AuditFilterBarProps {
  filters: AuditLogFilters;
  onChange: (filters: AuditLogFilters) => void;
  onClear: () => void;
}

const ACTION_OPTIONS = [
  { value: "", label: "All actions" },
  ...AUDIT_ACTIONS.map((a) => ({ value: a, label: a })),
];

const RESOURCE_TYPE_OPTIONS = [
  { value: "", label: "All resource types" },
  ...KNOWN_RESOURCE_TYPES.map((rt) => ({ value: rt, label: rt })),
  { value: "__other__", label: "Other (type below)" },
];

function hasActiveFilters(f: AuditLogFilters): boolean {
  return !!(
    f.search ||
    f.action ||
    f.resourceType ||
    f.resourceTypeCustom ||
    f.userId ||
    f.dateFrom ||
    f.dateTo
  );
}

export default function AuditFilterBar({
  filters,
  onChange,
  onClear,
}: AuditFilterBarProps) {
  // Debounced text fields — we hold a local copy and flush after 300 ms so
  // each keystroke doesn't trigger a network request.
  const [localSearch, setLocalSearch] = useState(filters.search);
  const [localUserId, setLocalUserId] = useState(filters.userId);
  const [localResourceTypeCustom, setLocalResourceTypeCustom] = useState(
    filters.resourceTypeCustom,
  );

  // Keep local state in sync if parent resets filters (e.g. "Clear" click).
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    if (
      prev.search !== filters.search ||
      prev.userId !== filters.userId ||
      prev.resourceTypeCustom !== filters.resourceTypeCustom
    ) {
      setLocalSearch(filters.search);
      setLocalUserId(filters.userId);
      setLocalResourceTypeCustom(filters.resourceTypeCustom);
    }
    prevFiltersRef.current = filters;
  }, [filters]);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userIdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customTypeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function debounce(
    timerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>,
    fn: () => void,
    delay = 300,
  ) {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(fn, delay);
  }

  const handleSearch = (v: string) => {
    setLocalSearch(v);
    debounce(searchTimerRef, () => onChange({ ...filters, search: v }));
  };

  const handleUserId = (v: string) => {
    setLocalUserId(v);
    debounce(userIdTimerRef, () => onChange({ ...filters, userId: v }));
  };

  const handleResourceTypeCustom = (v: string) => {
    setLocalResourceTypeCustom(v);
    debounce(customTypeTimerRef, () =>
      onChange({ ...filters, resourceTypeCustom: v }),
    );
  };

  const handleAction = (v: string) => {
    onChange({ ...filters, action: v });
  };

  const handleResourceType = (v: string) => {
    // When switching away from "Other", clear the custom value.
    onChange({
      ...filters,
      resourceType: v,
      resourceTypeCustom: v === "__other__" ? filters.resourceTypeCustom : "",
    });
  };

  const isOther = filters.resourceType === "__other__";
  const active = hasActiveFilters(filters);

  return (
    <div
      className="border-b bg-card"
      data-tour="audit-filter-bar"
    >
      {/* Mobile accordion */}
      <details className="md:hidden">
        <summary className="flex cursor-pointer select-none items-center gap-2 px-4 py-3 text-sm font-medium">
          <span>Filters</span>
          {active && (
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              !
            </span>
          )}
        </summary>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <FilterFields
            localSearch={localSearch}
            localUserId={localUserId}
            localResourceTypeCustom={localResourceTypeCustom}
            filters={filters}
            isOther={isOther}
            active={active}
            onSearch={handleSearch}
            onUserId={handleUserId}
            onResourceTypeCustom={handleResourceTypeCustom}
            onAction={handleAction}
            onResourceType={handleResourceType}
            onClear={onClear}
            onDateRange={(range) =>
              onChange({ ...filters, dateFrom: range.from, dateTo: range.to })
            }
          />
        </div>
      </details>

      {/* Desktop horizontal bar */}
      <div className="hidden md:flex md:flex-wrap md:items-end md:gap-3 md:px-6 md:py-3">
        <FilterFields
          localSearch={localSearch}
          localUserId={localUserId}
          localResourceTypeCustom={localResourceTypeCustom}
          filters={filters}
          isOther={isOther}
          active={active}
          onSearch={handleSearch}
          onUserId={handleUserId}
          onResourceTypeCustom={handleResourceTypeCustom}
          onAction={handleAction}
          onResourceType={handleResourceType}
          onClear={onClear}
          onDateRange={(range) =>
            onChange({ ...filters, dateFrom: range.from, dateTo: range.to })
          }
        />
      </div>
    </div>
  );
}

// ── Internal sub-component so we can render the same fields in both
//    mobile accordion and desktop flex bar without duplication.
interface FilterFieldsProps {
  localSearch: string;
  localUserId: string;
  localResourceTypeCustom: string;
  filters: AuditLogFilters;
  isOther: boolean;
  active: boolean;
  onSearch: (v: string) => void;
  onUserId: (v: string) => void;
  onResourceTypeCustom: (v: string) => void;
  onAction: (v: string) => void;
  onResourceType: (v: string) => void;
  onClear: () => void;
  onDateRange: (range: DateRange) => void;
}

function FilterFields({
  localSearch,
  localUserId,
  localResourceTypeCustom,
  filters,
  isOther,
  active,
  onSearch,
  onUserId,
  onResourceTypeCustom,
  onAction,
  onResourceType,
  onClear,
  onDateRange,
}: FilterFieldsProps) {
  return (
    <>
      {/* Search */}
      <div className="flex min-w-[220px] flex-1 flex-col gap-1">
        <label className="text-xs font-medium text-muted-foreground">
          Search
        </label>
        <Input
          type="text"
          value={localSearch}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Resource ID, IP, or user agent…"
          data-tour="audit-search-input"
        />
      </div>

      {/* Action */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-muted-foreground">
          Action
        </label>
        <SelectField
          value={filters.action}
          onValueChange={onAction}
          options={ACTION_OPTIONS}
          data-tour="audit-action-filter"
          className="md:w-40"
        />
      </div>

      {/* Resource type */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-muted-foreground">
          Resource type
        </label>
        <SelectField
          value={filters.resourceType}
          onValueChange={onResourceType}
          options={RESOURCE_TYPE_OPTIONS}
          data-tour="audit-resource-type-filter"
          className="md:w-48"
        />
        {isOther && (
          <Input
            type="text"
            value={localResourceTypeCustom}
            onChange={(e) => onResourceTypeCustom(e.target.value)}
            placeholder="Type resource type…"
            className="mt-1"
          />
        )}
      </div>

      {/* User ID */}
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
          User ID (UUID)
          <span
            title="Copy a user ID from any audit log row or from the Users admin page."
            className="cursor-help text-muted-foreground underline decoration-dotted"
          >
            ?
          </span>
        </label>
        <Input
          type="text"
          value={localUserId}
          onChange={(e) => onUserId(e.target.value)}
          placeholder="Paste a user UUID…"
          className="md:w-56"
          data-tour="audit-user-filter"
        />
      </div>

      {/* Date range */}
      <div className="flex flex-col gap-1" data-tour="audit-date-from">
        <span data-tour="audit-date-to" aria-hidden="true" className="sr-only" />
        <label className="text-xs font-medium text-muted-foreground">
          Date range
        </label>
        <DateRangePicker
          value={{ from: filters.dateFrom, to: filters.dateTo }}
          onValueChange={onDateRange}
          label="Date"
        />
      </div>

      {/* Clear */}
      <div className="flex flex-col justify-end">
        <button
          type="button"
          onClick={onClear}
          disabled={!active}
          className={cn(
            "rounded-md px-3 py-2 text-sm transition-colors",
            active
              ? "text-muted-foreground hover:bg-accent hover:text-foreground"
              : "cursor-not-allowed text-muted-foreground/40",
          )}
        >
          Clear filters
        </button>
      </div>
    </>
  );
}
