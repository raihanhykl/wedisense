"use client";

/**
 * The dropdown for choosing one option. Short lists open as a plain menu;
 * long lists get a search box. An option may have the value "" ("All
 * models", "Not specified").
 */

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Command } from "cmdk";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { popClass, triggerClass } from "./field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { RequiredGuard } from "./required-guard";

export interface SelectOption {
  value: string;
  label: string;
  /** Second line in the list; searched too. */
  hint?: string;
}

export interface SelectFieldProps {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  /** Shown while no option matches the value. */
  placeholder?: string;
  /** Text before the value on the button, e.g. "Sort". */
  prefix?: string;
  disabled?: boolean;
  required?: boolean;
  /** Draw attention to a value that is missing or wrong. */
  invalid?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "data-tour"?: string;
}

const SEARCH_FROM = 9;
// Radix reserves "" for "nothing chosen", so an empty option needs a stand-in.
const EMPTY = "__empty__";

const itemClass =
  "relative flex cursor-pointer select-none items-center rounded-sm py-2 pl-8 pr-3 text-sm outline-none";

export function SelectField({ required, className, ...props }: SelectFieldProps) {
  const Field = props.options.length >= SEARCH_FROM ? SearchSelect : MenuSelect;
  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <Field {...props} />
      {required && <RequiredGuard value={props.value} />}
    </div>
  );
}

type FieldProps = Omit<SelectFieldProps, "required" | "className">;

function TriggerText({ value, options, placeholder, prefix }: FieldProps) {
  const selected = options.find((o) => o.value === value);
  return (
    <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}>
      {prefix && <span className="text-muted-foreground">{prefix}: </span>}
      {selected?.label ?? placeholder ?? "Select…"}
    </span>
  );
}

function OptionText({ option, label }: { option: SelectOption; label?: React.ReactNode }) {
  if (!option.hint) return <>{label ?? option.label}</>;
  return (
    <span className="min-w-0">
      {label ?? option.label}
      <span className="block truncate text-xs font-normal text-muted-foreground">{option.hint}</span>
    </span>
  );
}

function MenuSelect(props: FieldProps) {
  const { value, onValueChange, options, disabled, id, invalid } = props;
  const known = options.some((o) => o.value === value);
  return (
    <SelectPrimitive.Root
      value={known ? value || EMPTY : ""}
      // Radix reports "" when the list changes under a value; not a choice.
      onValueChange={(v) => v && onValueChange(v === EMPTY ? "" : v)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={id}
        aria-label={props["aria-label"]}
        data-tour={props["data-tour"]}
        className={cn(triggerClass, invalid && "border-destructive")}
      >
        <TriggerText {...props} />
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          className={cn(
            popClass,
            "max-h-[min(20rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-1rem)] overflow-hidden",
          )}
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value || EMPTY}
                className={cn(
                  itemClass,
                  "data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[state=checked]:font-medium",
                )}
              >
                <SelectPrimitive.ItemIndicator className="absolute left-2">
                  <Check className="h-4 w-4" />
                </SelectPrimitive.ItemIndicator>
                <OptionText
                  option={o}
                  label={<SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>}
                />
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

function SearchSelect(props: FieldProps) {
  const { value, onValueChange, options, disabled, id, invalid } = props;
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        role="combobox"
        aria-expanded={open}
        id={id}
        disabled={disabled}
        aria-label={props["aria-label"]}
        data-tour={props["data-tour"]}
        className={cn(triggerClass, invalid && "border-destructive")}
      >
        <TriggerText {...props} />
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </PopoverTrigger>
      <PopoverContent className="w-[max(var(--radix-popover-trigger-width),14rem)] max-w-[calc(100vw-1rem)]">
        <Command
          // Plain "contains every typed word" instead of cmdk's fuzzy score,
          // which matches letters scattered across a label.
          filter={(_, search, keywords) => {
            const text = (keywords ?? []).join(" ").toLowerCase();
            return search.toLowerCase().split(/\s+/).every((word) => text.includes(word)) ? 1 : 0;
          }}
        >
          <SearchBox placeholder="Search…" />
          <Command.List className="max-h-64 overflow-y-auto overscroll-contain p-1">
            <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">
              No match.
            </Command.Empty>
            {options.map((o) => (
              <Command.Item
                key={o.value}
                value={o.value || EMPTY}
                keywords={[o.label, o.hint ?? ""]}
                onSelect={() => {
                  onValueChange(o.value);
                  setOpen(false);
                }}
                className={cn(itemClass, "data-[selected=true]:bg-accent")}
              >
                {o.value === value && <Check className="absolute left-2 h-4 w-4" />}
                <OptionText option={o} />
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Search box on top of a cmdk list. */
export function SearchBox(props: React.ComponentPropsWithoutRef<typeof Command.Input>) {
  return (
    <div className="flex items-center gap-2 border-b px-3">
      <Search className="h-4 w-4 shrink-0 opacity-50" />
      <Command.Input
        className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        {...props}
      />
    </div>
  );
}

export { itemClass as selectItemClass };
