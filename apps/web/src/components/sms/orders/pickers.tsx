"use client";

/**
 * Search-as-you-type pickers shared by the SPK form and the RTO booking form:
 * the sales person, and a ready unit at a showroom (with the conflict message
 * and alternatives when someone else booked it first).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet } from "@/lib/api";
import { variantLabel } from "@/lib/sms/labels";
import {
  describeBookingConflict,
  type BookingConflictDetail,
  type PersonOption,
  type UnitPickerResult,
} from "@/lib/sms/orders-types";

// ── People picker ──────────────────────────────────────────────────────

export interface PeoplePickerProps {
  value: PersonOption | null;
  onSelect: (p: PersonOption | null) => void;
  error?: string | null;
}

export function PeoplePicker({ value, onSelect, error }: PeoplePickerProps) {
  const [search, setSearch] = useState(value ? value.name : "");
  const [results, setResults] = useState<PersonOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchPeople = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const data = await apiGet<PersonOption[]>("/api/sms/people", {
        search: q || undefined,
        limit: 20,
      });
      setResults(data);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void fetchPeople(search);
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [search, fetchPeople]);

  // Load initial results
  useEffect(() => {
    void fetchPeople("");
  }, [fetchPeople]);

  const handleSelect = (p: PersonOption) => {
    setSearch(p.name);
    setOpen(false);
    onSelect(p);
  };

  return (
    <div className="relative">
      <input
        type="text"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
          onSelect(null);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search by name or employee ID"
        className={`w-full rounded-md border bg-background px-3 py-2 text-sm ${error ? "border-destructive" : ""}`}
      />
      {value && (
        <p className="mt-1 text-xs text-muted-foreground">
          {value.employeeId ? `ID: ${value.employeeId}` : "No employee ID"}
        </p>
      )}
      {open && results.length > 0 && (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border bg-popover shadow-md">
          {loading && (
            <div className="px-3 py-2 text-sm text-muted-foreground">Searching…</div>
          )}
          {results.map((p) => (
            <button
              key={p.id}
              type="button"
              onMouseDown={() => handleSelect(p)}
              className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-accent"
            >
              <span className="font-medium">{p.name}</span>
              {p.employeeId && (
                <span className="text-xs text-muted-foreground">ID: {p.employeeId}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── VIN picker ─────────────────────────────────────────────────────

export interface VinPickerProps {
  showroomId: string;
  value: UnitPickerResult | null;
  excludeIds: string[];
  conflict: BookingConflictDetail | null;
  onSelect: (unit: UnitPickerResult | null) => void;
}

export function VinPicker({ showroomId, value, excludeIds, conflict, onSelect }: VinPickerProps) {
  const [search, setSearch] = useState(value?.vin ?? "");
  const [results, setResults] = useState<UnitPickerResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchUnits = useCallback(
    async (q: string) => {
      if (q.length < 2) {
        setResults([]);
        return;
      }
      setLoading(true);
      try {
        const data = await apiGet<UnitPickerResult[]>("/api/sms/units", {
          showroomId,
          view: "ready",
          search: q,
          limit: 10,
        });
        setResults(data.filter((u) => !excludeIds.includes(u.id)));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    },
    [showroomId, excludeIds],
  );

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void fetchUnits(search);
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [search, fetchUnits]);

  const handleSelect = (unit: UnitPickerResult) => {
    setSearch(unit.vin);
    setOpen(false);
    onSelect(unit);
  };

  return (
    <div className="relative">
      <input
        type="text"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
          // Typing after a choice discards it, so the form can never submit a
          // VIN that is no longer the one shown in the box.
          if (value) onSelect(null);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search VIN (last 4+ chars)"
        className={`w-full rounded-md border bg-background px-3 py-2 text-sm font-mono ${conflict ? "border-destructive" : ""}`}
      />
      {value && !conflict && (
        <p className="mt-1 text-xs text-muted-foreground">{variantLabel(value.variant)}</p>
      )}
      {conflict && (
        <div className="mt-1 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
          <p className="font-medium">
            {describeBookingConflict(conflict)}
          </p>
          {conflict.alternatives.length > 0 && (
            <div className="mt-1">
              <span className="text-muted-foreground">Alternatives: </span>
              {conflict.alternatives.map((alt) => (
                <button
                  key={alt.id}
                  type="button"
                  onClick={() => {
                    setSearch(alt.vin);
                    onSelect({
                      id: alt.id,
                      vin: alt.vin,
                      variant: { id: "", name: alt.variantName, color: alt.color, model: { id: "", code: "", name: alt.modelName } },
                      physicalLocation: null,
                      status: "AVAILABLE",
                    });
                  }}
                  className="ml-1 font-mono underline hover:no-underline"
                >
                  {alt.vin}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {open && results.length > 0 && (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border bg-popover shadow-md">
          {loading && (
            <div className="px-3 py-2 text-sm text-muted-foreground">Searching…</div>
          )}
          {results.map((u) => (
            <button
              key={u.id}
              type="button"
              onMouseDown={() => handleSelect(u)}
              className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-accent"
            >
              <span className="font-mono font-semibold">{u.vin}</span>
              <span className="text-xs text-muted-foreground">{variantLabel(u.variant)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
