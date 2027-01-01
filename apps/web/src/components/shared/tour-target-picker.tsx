"use client";

/**
 * TourTargetPicker — searchable dropdown over registered data-tour values
 * with a raw CSS selector fallback. Used in the tour step form dialog so
 * admins can pick a target element without remembering exact selectors.
 */

import { useState, useId } from "react";
import { TOUR_TARGET_REGISTRY } from "@/lib/tour-registry";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";

const TARGET_OPTIONS = TOUR_TARGET_REGISTRY.map((e) => ({
  value: e.value,
  label: e.value,
  hint: e.description,
}));

interface TourTargetPickerProps {
  value: string;
  onChange: (next: string) => void;
  id?: string;
  hasError?: boolean;
}

/**
 * Build the resolved CSS selector for a known registry value.
 * Raw selectors (not in the registry) are returned as-is.
 */
function buildSelector(raw: string): string {
  const inRegistry = TOUR_TARGET_REGISTRY.some((e) => e.value === raw);
  if (inRegistry) return `[data-tour="${raw}"]`;
  return raw;
}

export default function TourTargetPicker({
  value,
  onChange,
  id,
  hasError = false,
}: TourTargetPickerProps) {
  const [mode, setMode] = useState<"dropdown" | "raw">(
    // Start in raw mode if the current value is not a registry entry
    TOUR_TARGET_REGISTRY.some((e) => e.value === value) || value === ""
      ? "dropdown"
      : "raw",
  );
  const inputId = useId();

  const resolvedSelector = value ? buildSelector(value) : "";

  const handleVerify = () => {
    if (!resolvedSelector) {
      toast.warning("No selector to verify.");
      return;
    }
    try {
      const el = document.querySelector(resolvedSelector);
      if (el) {
        toast.success(`Element found: ${el.tagName.toLowerCase()}`);
      } else {
        toast.error(`No element matched: ${resolvedSelector}`);
      }
    } catch {
      toast.error(`Invalid selector: ${resolvedSelector}`);
    }
  };

  return (
    <div className="space-y-1.5">
      {/* Mode toggle */}
      <div className="flex gap-2 text-xs">
        <button
          type="button"
          onClick={() => setMode("dropdown")}
          className={cn(
            "rounded px-2 py-0.5 font-medium",
            mode === "dropdown"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-accent",
          )}
        >
          Registry picker
        </button>
        <button
          type="button"
          onClick={() => setMode("raw")}
          className={cn(
            "rounded px-2 py-0.5 font-medium",
            mode === "raw"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-accent",
          )}
        >
          Raw CSS selector
        </button>
      </div>

      {mode === "dropdown" ? (
        <SelectField
          id={id ?? inputId}
          value={value}
          onValueChange={onChange}
          options={TARGET_OPTIONS}
          placeholder="Choose an element"
          invalid={hasError}
        />
      ) : (
        <Input
          id={id ?? inputId}
          type="text"
          value={value}
          placeholder="e.g. [data-tour='asset-list'] or .my-selector"
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            "font-mono",
            hasError && "border-destructive focus-visible:ring-destructive/50",
          )}
        />
      )}

      {/* Preview chip + verify */}
      {resolvedSelector && (
        <div className="flex items-center gap-2">
          <span className="truncate rounded bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
            {resolvedSelector}
          </span>
          <button
            type="button"
            onClick={handleVerify}
            className="shrink-0 rounded border px-2 py-0.5 text-xs hover:bg-accent"
          >
            Verify on this page
          </button>
        </div>
      )}
    </div>
  );
}
