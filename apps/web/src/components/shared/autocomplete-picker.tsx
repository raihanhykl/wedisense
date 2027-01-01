"use client";

import { useEffect, useState } from "react";
import { Command } from "cmdk";
import { Check, ChevronDown, Loader2, Plus, X } from "lucide-react";
import { triggerClass } from "@/components/ui/field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchBox } from "@/components/ui/select-field";
import { cn } from "@/lib/utils";

// Autocomplete picker backed by a Popover + cmdk for keyboard / edge-safe
// behaviour, used by VendorPicker and ProductPicker.
//
// Props/exports are intentionally identical to the previous version so all
// callers remain unchanged. The key difference is that the dropdown is now
// a Radix Popover, so it works inside dialogs and near screen edges.

export interface AutocompleteItem {
  id: string;
  label: string;
  /** Optional second line shown in muted text under the label. */
  subtitle?: string;
}

interface AutocompletePickerProps<T> {
  /** Currently selected entity, or null when nothing is selected. */
  value: AutocompleteItem | null;
  /** Fired when the user picks an item OR clears the selection. */
  onChange: (next: AutocompleteItem | null) => void;
  /** Fetch matches for a query. Empty query is allowed. */
  searchFn: (query: string) => Promise<T[]>;
  /** Map a raw API item to the AutocompleteItem shape. */
  toItem: (t: T) => AutocompleteItem;
  /** When provided, enables the "+ Create new" affordance. */
  onCreate?: (name: string) => Promise<T>;
  /** Alternative to `onCreate` for flows that need more input. */
  onCreateRequest?: (name: string) => void;
  createNoun?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  name?: string;
  minQueryLength?: number;
  debounceMs?: number;
  className?: string;
  emptyMessage?: string;
  /** Pre-fill the search box and auto-open — only takes effect when
   *  nothing is currently selected. */
  prefilledQuery?: string;
}

export default function AutocompletePicker<T>({
  value,
  onChange,
  searchFn,
  toItem,
  onCreate,
  onCreateRequest,
  createNoun = "item",
  placeholder = "Search…",
  disabled,
  invalid,
  id,
  minQueryLength = 0,
  debounceMs = 250,
  className,
  emptyMessage = "No results.",
  prefilledQuery,
}: AutocompletePickerProps<T>) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [results, setResults] = useState<AutocompleteItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  // Debounce keystrokes into the query that drives the fetch.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(input), debounceMs);
    return () => clearTimeout(t);
  }, [input, debounceMs]);

  // Honor `prefilledQuery` — fires when the parent passes a new value and
  // nothing is selected. Popover opens with the text pre-filled so the
  // "+ Save as new …" row is one click away.
  useEffect(() => {
    if (prefilledQuery && !value) {
      setInput(prefilledQuery);
      setOpen(true);
    }
    // Key off prefilledQuery only — user typing must not be overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefilledQuery]);

  // Run the search when debounced query or open state changes.
  useEffect(() => {
    if (!open) return;
    if (debouncedQuery.length < minQueryLength) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    searchFn(debouncedQuery)
      .then((rows) => {
        if (cancelled) return;
        setResults(rows.map(toItem));
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
    // Intentionally exclude searchFn/toItem — inline-defined and would
    // re-trigger on every parent render. Query is the effective input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, open, minQueryLength]);

  const trimmed = input.trim();
  const exactMatch = results.some(
    (r) => r.label.toLowerCase() === trimmed.toLowerCase(),
  );
  const canShowCreate =
    (onCreate !== undefined || onCreateRequest !== undefined) &&
    trimmed.length > 0 &&
    !exactMatch &&
    !loading &&
    // Results still belong to the previous text: a match may be on its way.
    debouncedQuery === input;

  const commitSelect = (item: AutocompleteItem) => {
    onChange(item);
    setInput("");
    setOpen(false);
  };

  const handleCreate = async () => {
    if (!trimmed) return;
    if (onCreateRequest) {
      setOpen(false);
      onCreateRequest(trimmed);
      return;
    }
    if (!onCreate) return;
    setCreating(true);
    try {
      const created = await onCreate(trimmed);
      commitSelect(toItem(created));
    } catch {
      // parent surfaces error
    } finally {
      setCreating(false);
    }
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setInput("");
  };

  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <Popover open={open && !disabled} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          type="button"
          id={id}
          disabled={disabled}
          className={cn(
            triggerClass,
            invalid && "border-destructive",
            value && "pr-9",
          )}
        >
          {value ? (
            <span className="min-w-0 flex-1 truncate text-left">
              <span className="font-medium">{value.label}</span>
              {value.subtitle && (
                <span className="ml-2 text-xs text-muted-foreground">
                  {value.subtitle}
                </span>
              )}
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-left text-muted-foreground">
              {placeholder}
            </span>
          )}
          {!value && <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />}
        </PopoverTrigger>

        <PopoverContent className="w-[max(var(--radix-popover-trigger-width),16rem)] max-w-[calc(100vw-1rem)]">
          <Command shouldFilter={false}>
            <SearchBox
              value={input}
              onValueChange={setInput}
              placeholder={placeholder}
            />
            <Command.List className="max-h-64 overflow-y-auto overscroll-contain p-1">
              {loading && (
                <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Searching…
                </div>
              )}
              {!loading && results.length === 0 && !canShowCreate && (
                <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {emptyMessage}
                </Command.Empty>
              )}
              {results.map((item) => (
                <Command.Item
                  key={item.id}
                  value={item.id}
                  onSelect={() => commitSelect(item)}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm data-[selected=true]:bg-accent"
                >
                  <Check
                    className={cn(
                      "h-4 w-4 shrink-0",
                      item.id === value?.id ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{item.label}</span>
                    {item.subtitle && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {item.subtitle}
                      </span>
                    )}
                  </span>
                </Command.Item>
              ))}
              {canShowCreate && (
                <Command.Item
                  value="__create__"
                  onSelect={() => void handleCreate()}
                  disabled={creating}
                  className="flex cursor-pointer items-center gap-2 rounded-sm border-t px-3 py-2 text-sm data-[selected=true]:bg-accent disabled:opacity-50"
                >
                  {creating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5 text-primary" />
                  )}
                  <span>
                    Save{" "}
                    <span className="font-medium">&ldquo;{trimmed}&rdquo;</span>{" "}
                    as new {createNoun}
                  </span>
                </Command.Item>
              )}
            </Command.List>
          </Command>
        </PopoverContent>
      </Popover>

      {/* Clear button — only shown when a value is selected. */}
      {value && !disabled && (
        <button
          type="button"
          onClick={() => {
            onChange(null);
            setInput("");
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Clear selection"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
