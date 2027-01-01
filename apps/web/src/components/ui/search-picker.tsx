"use client";

/** A picker that searches on the server while you type. */

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { triggerClass } from "./field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { SearchBox } from "./select-field";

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
  disabled?: boolean;
  "data-tour"?: string;
}

export function SearchPicker<T extends { id: string }>({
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
  disabled,
  "data-tour": dataTour,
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
          disabled={disabled}
          data-tour={dataTour}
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
