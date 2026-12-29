"use client";

/**
 * Pickers that search on the server while you type: a person (sales, PIC) and
 * a ready unit at a showroom, with the conflict message and alternatives when
 * someone else booked it first.
 */

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { ChevronDown, X } from "lucide-react";
import { triggerClass } from "@/components/ui/field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchBox } from "@/components/ui/select-field";
import { apiGet } from "@/lib/api";
import { variantLabel } from "@/lib/sms/labels";
import {
  describeBookingConflict,
  type BookingConflictDetail,
  type PersonOption,
  type UnitPickerResult,
} from "@/lib/sms/orders-types";
import { cn } from "@/lib/utils";

// ── Shared picker ──────────────────────────────────────────────────────

interface SearchPickerProps<T extends { id: string }> {
  /** Text of the chosen item; null when nothing is chosen. */
  valueText: string | null;
  /** Muted text before the value, e.g. "Sales". */
  prefix?: string;
  placeholder: string;
  searchPlaceholder: string;
  ariaLabel: string;
  invalid?: boolean;
  mono?: boolean;
  className?: string;
  queryKey: readonly unknown[];
  fetchItems: (search: string) => Promise<T[]>;
  excludeIds?: string[];
  renderItem: (item: T) => React.ReactNode;
  onSelect: (item: T | null) => void;
}

function SearchPicker<T extends { id: string }>({
  valueText,
  prefix,
  placeholder,
  searchPlaceholder,
  ariaLabel,
  invalid,
  mono,
  className,
  queryKey,
  fetchItems,
  excludeIds = [],
  renderItem,
  onSelect,
}: SearchPickerProps<T>) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);

  const { data, isError, isFetching } = useQuery({
    queryKey: [...queryKey, search],
    queryFn: () => fetchItems(search),
    enabled: open,
    // Someone else may have booked the unit since the last search.
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
  const items = (data ?? []).filter((item) => !excludeIds.includes(item.id));

  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setInput("");
        }}
      >
        <PopoverTrigger
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={`${ariaLabel}: ${valueText ?? placeholder}`}
          className={cn(triggerClass, invalid && "border-destructive", valueText && "pr-9")}
        >
          <span
            className={cn(
              "min-w-0 flex-1 truncate",
              !valueText && "text-muted-foreground",
              valueText && mono && "font-mono",
            )}
          >
            {prefix && <span className="font-sans text-muted-foreground">{prefix}: </span>}
            {valueText ?? placeholder}
          </span>
          {!valueText && <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />}
        </PopoverTrigger>
        <PopoverContent className="w-[max(var(--radix-popover-trigger-width),16rem)] max-w-[calc(100vw-1rem)]">
          <Command shouldFilter={false}>
            <SearchBox
              value={input}
              onValueChange={setInput}
              placeholder={searchPlaceholder}
              maxLength={255}
            />
            <Command.List className="max-h-64 overflow-y-auto overscroll-contain p-1">
              {items.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {isError ? "Could not load the list." : isFetching ? "Searching…" : "No match."}
                </p>
              )}
              {items.map((item) => (
                <Command.Item
                  key={item.id}
                  value={item.id}
                  onSelect={() => {
                    onSelect(item);
                    setOpen(false);
                    setInput("");
                  }}
                  className="flex cursor-pointer flex-col rounded-sm px-3 py-2 text-sm data-[selected=true]:bg-accent"
                >
                  {renderItem(item)}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </PopoverContent>
      </Popover>
      {valueText && (
        <button
          type="button"
          aria-label={`Clear ${ariaLabel}`}
          onClick={() => onSelect(null)}
          className="absolute right-2 top-[19px] -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

// ── People picker ──────────────────────────────────────────────────────

export interface PeoplePickerProps {
  value: Pick<PersonOption, "id" | "name"> | null;
  onSelect: (p: PersonOption | null) => void;
  error?: string | null;
  label?: string;
  /** Repeat the label inside the button, for filter bars without labels. */
  inlineLabel?: boolean;
  placeholder?: string;
  className?: string;
}

export function PeoplePicker({
  value,
  onSelect,
  error,
  label = "Sales person",
  inlineLabel = false,
  placeholder = "Choose a person",
  className,
}: PeoplePickerProps) {
  return (
    <SearchPicker<PersonOption>
      valueText={value?.name ?? null}
      prefix={inlineLabel ? label : undefined}
      placeholder={placeholder}
      searchPlaceholder="Name or employee ID"
      ariaLabel={label}
      invalid={Boolean(error)}
      className={className}
      queryKey={["sms", "people"]}
      fetchItems={(search) =>
        apiGet<PersonOption[]>("/api/sms/people", { search: search || undefined, limit: 20 })
      }
      renderItem={(p) => (
        <>
          <span className="font-medium">{p.name}</span>
          {p.employeeId && (
            <span className="text-xs text-muted-foreground">ID: {p.employeeId}</span>
          )}
        </>
      )}
      onSelect={onSelect}
    />
  );
}

// ── VIN picker ─────────────────────────────────────────────────────────

export interface VinPickerProps {
  showroomId: string;
  value: UnitPickerResult | null;
  excludeIds: string[];
  conflict: BookingConflictDetail | null;
  onSelect: (unit: UnitPickerResult | null) => void;
  /** The field was left empty. */
  invalid?: boolean;
}

export function VinPicker({
  showroomId,
  value,
  excludeIds,
  conflict,
  invalid = false,
  onSelect,
}: VinPickerProps) {
  return (
    <div>
      <SearchPicker<UnitPickerResult>
        valueText={value?.vin ?? null}
        placeholder="Choose a ready unit"
        searchPlaceholder="VIN, engine number or plate"
        ariaLabel="Unit"
        invalid={invalid || conflict !== null}
        mono
        queryKey={["sms", "ready-units", showroomId]}
        fetchItems={(search) =>
          apiGet<UnitPickerResult[]>("/api/sms/units", {
            showroomId,
            view: "ready",
            search: search || undefined,
            // Room for units already on the form, which are left out below.
            limit: 10 + excludeIds.length,
          })
        }
        excludeIds={excludeIds}
        renderItem={(u) => (
          <>
            <span className="font-mono font-semibold">{u.vin}</span>
            <span className="text-xs text-muted-foreground">{variantLabel(u.variant)}</span>
          </>
        )}
        onSelect={onSelect}
      />
      {value && !conflict && (
        <p className="mt-1 text-xs text-muted-foreground">{variantLabel(value.variant)}</p>
      )}
      {conflict && (
        <div className="mt-1 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
          <p className="font-medium">{describeBookingConflict(conflict)}</p>
          {conflict.alternatives.length > 0 && (
            <div className="mt-1">
              <span className="text-muted-foreground">Alternatives: </span>
              {conflict.alternatives.map((alt) => (
                <button
                  key={alt.id}
                  type="button"
                  onClick={() =>
                    onSelect({
                      id: alt.id,
                      vin: alt.vin,
                      variant: {
                        id: "",
                        name: alt.variantName,
                        color: alt.color,
                        model: { id: "", code: "", name: alt.modelName },
                      },
                      physicalLocation: null,
                      status: "AVAILABLE",
                    })
                  }
                  className="ml-1 font-mono underline hover:no-underline"
                >
                  {alt.vin}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
