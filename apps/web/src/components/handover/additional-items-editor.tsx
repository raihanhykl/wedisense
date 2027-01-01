"use client";

/**
 * Things handed over together with the assets but not registered in the AMS:
 * mouse, laptop bag, charger, … One click per common item, or type your own.
 */

import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { CONDITION_OPTIONS, newAdditionalItem, type AdditionalItem } from "@/lib/handover";
import { cn } from "@/lib/utils";

/** In Indonesian: these words are printed on the letter. */
const COMMON_ITEMS = ["Mouse", "Charger", "Tas Laptop", "Sleeve Laptop", "USB Hub", "Keyboard", "Headset"];

interface AdditionalItemsEditorProps {
  value: AdditionalItem[];
  onChange: (items: AdditionalItem[]) => void;
  /** Name and brand only, for the bulk form. */
  compact?: boolean;
  "data-tour"?: string;
}

export default function AdditionalItemsEditor({
  value,
  onChange,
  compact = false,
  "data-tour": dataTour,
}: AdditionalItemsEditorProps) {
  const add = (name: string) => onChange([...value, newAdditionalItem({ name })]);
  const update = (key: string, fields: Partial<AdditionalItem>) =>
    onChange(value.map((item) => (item.key === key ? { ...item, ...fields } : item)));

  return (
    <div className="space-y-3" data-tour={dataTour}>
      <div className="flex flex-wrap gap-2">
        {COMMON_ITEMS.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => add(name)}
            className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="h-3 w-3" />
            {name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => add("")}
          className="inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs font-medium text-muted-foreground hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-3 w-3" />
          Something else
        </button>
      </div>

      {value.map((item, index) => {
        const label = `Additional item ${index + 1}`;
        return (
          <div
            key={item.key}
            className={cn(
              "relative grid gap-2 rounded-md border p-3 pr-12",
              compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-[1fr_1.3fr_1fr_8rem_1.3fr]",
            )}
          >
            <Input
              value={item.name}
              autoFocus={item.name === ""}
              maxLength={100}
              placeholder="Item, e.g. Mouse"
              aria-label={`${label}: item`}
              onChange={(e) => update(item.key, { name: e.target.value })}
            />
            <Input
              value={item.specification}
              maxLength={200}
              placeholder="Brand / type (optional)"
              aria-label={`${label}: brand or type`}
              onChange={(e) => update(item.key, { specification: e.target.value })}
            />
            {!compact && (
              <>
                <Input
                  value={item.serialNumber}
                  maxLength={100}
                  placeholder="Serial (optional)"
                  aria-label={`${label}: serial number`}
                  onChange={(e) => update(item.key, { serialNumber: e.target.value })}
                />
                <SelectField
                  value={item.condition}
                  onValueChange={(condition) => update(item.key, { condition })}
                  options={CONDITION_OPTIONS}
                  aria-label={`${label}: condition`}
                />
                <Input
                  value={item.itemNotes}
                  maxLength={500}
                  placeholder="Remarks (optional)"
                  aria-label={`${label}: remarks`}
                  onChange={(e) => update(item.key, { itemNotes: e.target.value })}
                />
              </>
            )}
            <button
              type="button"
              onClick={() => onChange(value.filter((other) => other.key !== item.key))}
              aria-label={`Remove ${item.name || label.toLowerCase()}`}
              className="absolute right-2 top-3 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
