"use client";

import { Settings2, RotateCcw } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";

interface ColumnDef {
  key: string;
  label: string;
}

interface ColumnsMenuProps {
  /** All toggleable columns in display order. Non-toggleable columns
   *  (checkbox / asset # / actions) are intentionally excluded — they're
   *  structural, not display preferences. */
  columns: ColumnDef[];
  /** Map of column key → currently-visible. */
  visible: Record<string, boolean>;
  /** Toggle a single column. */
  onToggle: (key: string) => void;
  /** Reset all columns to their defaults. */
  onReset: () => void;
}

export default function ColumnsMenu({
  columns,
  visible,
  onToggle,
  onReset,
}: ColumnsMenuProps) {
  const hiddenCount = columns.filter((c) => !visible[c.key]).length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm font-medium hover:bg-accent"
          data-tour="columns-menu"
        >
          <Settings2 className="h-3.5 w-3.5" />
          <span>Columns</span>
          {hiddenCount > 0 && (
            <span className="rounded-sm bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">
              {hiddenCount} hidden
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0">
        <div className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
          Show columns
        </div>
        <ul className="max-h-72 overflow-y-auto py-1">
          {columns.map((col) => (
            <li key={col.key}>
              <label
                htmlFor={`col-${col.key}`}
                className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-accent"
              >
                <Checkbox
                  id={`col-${col.key}`}
                  checked={!!visible[col.key]}
                  onCheckedChange={() => onToggle(col.key)}
                />
                <span>{col.label}</span>
              </label>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onReset}
          className="flex w-full items-center gap-2 border-t px-3 py-2 text-xs text-muted-foreground hover:bg-accent"
        >
          <RotateCcw className="h-3 w-3" />
          Reset to default
        </button>
      </PopoverContent>
    </Popover>
  );
}
