"use client";

import { useId, useMemo } from "react";
import LocationTreePicker from "@/components/shared/location-tree-picker";
import { SelectField } from "@/components/ui/select-field";
import { useLocationTree } from "@/hooks/use-reference-data";
import { findPath } from "@/lib/location-tree";
import type { LocationLevel } from "@/lib/location-types";

const SITE_ONLY: readonly LocationLevel[] = ["SITE"];

interface AssetLocationFieldsProps {
  /** Id of the sub-area when one is chosen, otherwise of the site. */
  value: string;
  onChange: (locationId: string) => void;
  label?: string;
  required?: boolean;
  error?: string;
  disabled?: boolean;
}

/**
 * Where an asset is: the site, and optionally the sub-area inside it. Renders
 * two fields side by side in a grid, or below each other in a plain form.
 */
export default function AssetLocationFields({
  value,
  onChange,
  label = "Location",
  required,
  error,
  disabled,
}: AssetLocationFieldsProps) {
  const id = useId();
  const { data: tree } = useLocationTree();
  const path = useMemo(() => (value && tree ? findPath(tree, value) : []), [tree, value]);
  const site = path.find((n) => n.level === "SITE");
  const area = path.find((n) => n.level === "AREA");
  const areas = site?.children.filter((n) => n.isActive) ?? [];

  return (
    <>
      <div className="min-w-0">
        <label htmlFor={`${id}-site`} className="mb-1 block text-sm font-medium">
          {label}
          {required && <span className="text-destructive"> *</span>}
        </label>
        <LocationTreePicker
          id={`${id}-site`}
          value={site?.id ?? (value || null)}
          onChange={(next) => next && next !== site?.id && onChange(next)}
          levels={SITE_ONLY}
          invalid={!!error}
          disabled={disabled}
        />
        {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      </div>
      <div className="min-w-0">
        <label htmlFor={`${id}-area`} className="mb-1 block text-sm font-medium">
          Sub-area <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <SelectField
          id={`${id}-area`}
          value={area?.id ?? ""}
          onValueChange={(next) => site && onChange(next || site.id)}
          options={
            areas.length > 0 || area
              ? [
                  { value: "", label: "Not specified" },
                  ...areas.map((n) => ({ value: n.id, label: n.name })),
                ]
              : []
          }
          placeholder={
            area
              ? `${area.name} (archived)`
              : site
                ? "This location has no sub-areas"
                : "Choose a location first"
          }
          disabled={disabled || (areas.length === 0 && !area)}
          data-tour="asset-sub-area"
        />
      </div>
    </>
  );
}
