"use client";

/**
 * Pickers that search on the server while you type: a person (sales, PIC) and
 * a ready unit at a showroom, with the conflict message and alternatives when
 * someone else booked it first.
 */

import { SearchPicker } from "@/components/ui/search-picker";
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
