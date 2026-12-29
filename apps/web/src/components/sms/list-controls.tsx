"use client";

/** Search, filters, sorting and paging, shared by every stock list. */

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import { PeoplePicker } from "@/components/sms/orders/pickers";
import { useShowroom } from "@/components/sms/showroom-context";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiGet, type PaginationMeta } from "@/lib/api";
import type { PersonOption } from "@/lib/sms/orders-types";
import { cn } from "@/lib/utils";

// ── Sorting ────────────────────────────────────────────────────────────

export interface Sort {
  sortBy: string;
  sortOrder: string;
}

export interface SortChoice extends Sort {
  label: string;
}

/** A sortable column heading: first click ascending, second descending. */
export function SortHeader({
  column,
  sort,
  onSort,
  children,
}: {
  column: string;
  sort: Sort;
  onSort: (sort: Sort) => void;
  children: React.ReactNode;
}) {
  const active = sort.sortBy === column;
  const ascending = sort.sortOrder === "asc";
  const Icon = !active ? ArrowUpDown : ascending ? ArrowUp : ArrowDown;
  return (
    <th
      className="px-4 py-3 text-left font-medium"
      aria-sort={active ? (ascending ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onSort({ sortBy: column, sortOrder: active && ascending ? "desc" : "asc" })}
        className="-mx-1 inline-flex items-center gap-1 whitespace-nowrap rounded px-1 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {children}
        <Icon className={cn("h-3.5 w-3.5", !active && "opacity-40")} />
      </button>
    </th>
  );
}

// ── Toolbar ────────────────────────────────────────────────────────────

interface ListToolbarProps {
  search: string;
  onSearch: (search: string) => void;
  searchPlaceholder: string;
  searchTour?: string;
  /** New results are on their way. */
  busy: boolean;
  /** How many filters are set, search included. */
  activeCount: number;
  onClear: () => void;
  sort: Sort;
  sortChoices: readonly SortChoice[];
  onSort: (sort: Sort) => void;
  /** Filter pickers. */
  children?: React.ReactNode;
}

export function ListToolbar({
  search,
  onSearch,
  searchPlaceholder,
  searchTour,
  busy,
  activeCount,
  onClear,
  sort,
  sortChoices,
  onSort,
  children,
}: ListToolbarProps) {
  // On phones the filters fold away under a button; from `md` up they show.
  const [open, setOpen] = useState(false);
  const filterCount = activeCount - (search ? 1 : 0);

  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={onSearch}
          placeholder={searchPlaceholder}
          dataTour={searchTour}
          busy={busy}
        />
        {children && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex h-[38px] items-center gap-2 rounded-md border px-3 text-sm font-medium shadow-sm hover:bg-accent md:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
            {filterCount > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                {filterCount}
              </span>
            )}
          </button>
        )}
        <SelectField
          prefix="Sort"
          value={`${sort.sortBy}:${sort.sortOrder}`}
          onValueChange={(value) => {
            const choice = sortChoices.find((c) => `${c.sortBy}:${c.sortOrder}` === value);
            if (choice) onSort({ sortBy: choice.sortBy, sortOrder: choice.sortOrder });
          }}
          options={sortChoices.map((c) => ({
            value: `${c.sortBy}:${c.sortOrder}`,
            label: c.label,
          }))}
          aria-label="Sort"
          className="min-w-[10rem] flex-1 md:ml-auto md:w-64 md:flex-none"
        />
      </div>
      {children && (
        <div
          className={cn(
            "grid-cols-1 gap-2 sm:grid-cols-2 md:flex md:flex-wrap md:items-center",
            open ? "grid" : "hidden",
          )}
        >
          {children}
          {activeCount > 0 && <ClearButton onClick={onClear} />}
        </div>
      )}
    </div>
  );
}

/** Width of a filter picker in the toolbar. */
export const filterWidth = "md:w-56";

function ClearButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-[38px] items-center justify-center gap-1 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <X className="h-4 w-4" />
      Clear filters
    </button>
  );
}

function SearchInput({
  value,
  onChange,
  placeholder,
  dataTour,
  busy,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  dataTour?: string;
  busy: boolean;
}) {
  const [input, setInput] = useState(value);
  // The last value this box reported. A different `value` came from outside
  // (Clear filters, the menu), so the box has to follow it.
  const reported = useRef(value);
  useEffect(() => {
    if (value !== reported.current) {
      reported.current = value;
      setInput(value);
    }
  }, [value]);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    const next = input.trim();
    if (next === reported.current) return;
    const timer = setTimeout(() => {
      reported.current = next;
      onChangeRef.current(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);

  return (
    <div className="relative w-full md:w-auto md:min-w-0 md:max-w-sm md:flex-1">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
      </span>
      <Input
        type="search"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={200}
        data-tour={dataTour}
        className="pl-9"
      />
    </div>
  );
}

/** Filter by sales person. Hidden from users who may not look people up. */
export function SalesFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { can } = useShowroom();
  const allowed = can("sms-orders:manage") || can("sms-show-units:manage");
  const [picked, setPicked] = useState<PersonOption | null>(null);
  // After a reload only the id is known, from the URL.
  const { data } = useQuery({
    queryKey: ["sms", "person", value],
    queryFn: () => apiGet<PersonOption[]>("/api/sms/people", { id: value }),
    enabled: allowed && value !== "" && picked?.id !== value,
  });
  if (!allowed) return null;

  const name = picked?.id === value ? picked.name : (data?.[0]?.name ?? "…");
  return (
    <PeoplePicker
      label="Sales"
      inlineLabel
      placeholder="Anyone"
      value={value ? { id: value, name } : null}
      onSelect={(person) => {
        setPicked(person);
        onChange(person?.id ?? "");
      }}
      className={filterWidth}
    />
  );
}

// ── Tabs and paging ────────────────────────────────────────────────────

export function ListTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="mb-4 overflow-x-auto border-b" role="group" aria-label={label}>
      <div className="flex gap-1">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={value === tab.value}
            onClick={() => onChange(tab.value)}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              value === tab.value
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ListPagination({
  meta,
  onPage,
}: {
  meta: PaginationMeta;
  onPage: (page: string) => void;
}) {
  if (meta.totalPages <= 1) return null;
  const button =
    "rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">
        Page {meta.page} of {meta.totalPages} ({meta.total} total)
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={meta.page <= 1}
          onClick={() => onPage(String(meta.page - 1))}
          className={button}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onPage(String(meta.page + 1))}
          className={button}
        >
          Next
        </button>
      </div>
    </div>
  );
}
