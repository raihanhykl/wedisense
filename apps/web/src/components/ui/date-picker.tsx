"use client";

/**
 * Date pickers. Values are the same strings the native inputs used:
 * `YYYY-MM-DD` for a date and `YYYY-MM-DDTHH:mm` for a date with time, both
 * in WIB. An empty string means "no value".
 */

import * as React from "react";
import { CalendarDays, X } from "lucide-react";
import type { Matcher } from "react-day-picker";
import { nowDateTimeInputValue, todayInputValue } from "@/lib/sms/labels";
import { cn } from "@/lib/utils";
import { Calendar, dayLabel, parseDay, toDay } from "./calendar";
import { triggerClass } from "./field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { RequiredGuard } from "./required-guard";
import { SelectField } from "./select-field";

interface PickerProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Earliest / latest day, `YYYY-MM-DD` (a time part is ignored). */
  min?: string;
  max?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  placeholder?: string;
  "aria-label"?: string;
  "data-tour"?: string;
}

function outsideLimits(min?: string, max?: string): Matcher[] {
  const before = parseDay(min);
  const after = parseDay(max);
  return [...(before ? [{ before }] : []), ...(after ? [{ after }] : [])];
}

const footerButton =
  "rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40";

function PickerShell({
  props,
  text,
  open,
  onOpenChange,
  children,
}: {
  props: PickerProps;
  text: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("relative w-full min-w-0", props.className)}>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger
          type="button"
          id={props.id}
          disabled={props.disabled}
          // The label alone would hide the chosen date from screen readers.
          aria-label={props["aria-label"] ? `${props["aria-label"]}: ${text}` : undefined}
          data-tour={props["data-tour"]}
          className={cn(triggerClass, props.invalid && "border-destructive")}
        >
          <span className={cn("truncate", !props.value && "text-muted-foreground")}>{text}</span>
          <CalendarDays className="h-4 w-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent>{children}</PopoverContent>
      </Popover>
      {props.required && <RequiredGuard value={props.value} />}
    </div>
  );
}

export function DatePicker(props: PickerProps) {
  const { value, onValueChange, min, max, required } = props;
  const [open, setOpen] = React.useState(false);
  const today = todayInputValue();
  const pick = (day: string) => {
    onValueChange(day);
    setOpen(false);
  };
  const todayAllowed = (!min || today >= min.slice(0, 10)) && (!max || today <= max.slice(0, 10));

  return (
    <PickerShell
      props={props}
      text={value ? dayLabel(value) : (props.placeholder ?? "Pick a date")}
      open={open}
      onOpenChange={setOpen}
    >
      <Calendar
        mode="single"
        autoFocus
        today={parseDay(today)}
        selected={parseDay(value)}
        defaultMonth={parseDay(value) ?? parseDay(today)}
        disabled={outsideLimits(min, max)}
        onDayClick={(day, modifiers) => {
          if (!modifiers.disabled) pick(toDay(day));
        }}
      />
      <div className="flex justify-between border-t p-2">
        <button
          type="button"
          className={footerButton}
          disabled={!todayAllowed}
          onClick={() => pick(today)}
        >
          Today
        </button>
        {!required && value && (
          <button type="button" className={footerButton} onClick={() => pick("")}>
            Clear
          </button>
        )}
      </div>
    </PickerShell>
  );
}

const twoDigits = (count: number) =>
  Array.from({ length: count }, (_, n) => {
    const text = String(n).padStart(2, "0");
    return { value: text, label: text };
  });
const HOURS = twoDigits(24);
const MINUTES = twoDigits(60);

export function DateTimePicker(props: PickerProps) {
  const { value, onValueChange, min, max, required } = props;
  const [open, setOpen] = React.useState(false);
  const now = nowDateTimeInputValue();
  const [day = "", time = ""] = (value || "").split("T");
  const [hour = "00", minute = "00"] = (time || now.slice(11)).split(":");
  const set = (d: string, h: string, m: string) => onValueChange(`${d || now.slice(0, 10)}T${h}:${m}`);

  return (
    <PickerShell
      props={props}
      text={value ? `${dayLabel(value)}, ${hour}:${minute}` : (props.placeholder ?? "Pick a date and time")}
      open={open}
      onOpenChange={setOpen}
    >
      <Calendar
        mode="single"
        autoFocus
        today={parseDay(now)}
        selected={parseDay(day)}
        defaultMonth={parseDay(day) ?? parseDay(now)}
        disabled={outsideLimits(min, max)}
        onDayClick={(d, modifiers) => {
          if (!modifiers.disabled) set(toDay(d), hour, minute);
        }}
      />
      <div className="flex items-center gap-2 border-t px-3 py-2">
        <span className="mr-auto text-sm text-muted-foreground">Time (WIB)</span>
        <SelectField
          aria-label="Hour"
          className="w-20"
          options={HOURS}
          value={hour}
          onValueChange={(h) => set(day, h, minute)}
        />
        <span>:</span>
        <SelectField
          aria-label="Minute"
          className="w-20"
          options={MINUTES}
          value={minute}
          onValueChange={(m) => set(day, hour, m)}
        />
      </div>
      <div className="flex items-center gap-1 border-t p-2">
        <button type="button" className={footerButton} onClick={() => onValueChange(now)}>
          Now
        </button>
        {!required && value && (
          <button type="button" className={footerButton} onClick={() => onValueChange("")}>
            Clear
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="ml-auto rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          Done
        </button>
      </div>
    </PickerShell>
  );
}

// ── Range (list filters) ─────────────────────────────────────────────

export interface DateRange {
  from: string;
  to: string;
}

interface DateRangePickerProps {
  value: DateRange;
  onValueChange: (range: DateRange) => void;
  /** What the range applies to, e.g. "Dispatched". */
  label: string;
  /** Offer ranges ahead of today (planned dates) instead of behind it. */
  future?: boolean;
  className?: string;
}

function shift(day: string, days: number): string {
  const date = parseDay(day) as Date;
  date.setDate(date.getDate() + days);
  return toDay(date);
}

function presets(future: boolean): Array<{ label: string; range: DateRange }> {
  const today = todayInputValue();
  const monthStart = `${today.slice(0, 8)}01`;
  const start = parseDay(monthStart) as Date;
  const monthEnd = toDay(new Date(start.getFullYear(), start.getMonth() + 1, 0));
  const lastMonthEnd = shift(monthStart, -1);
  return [
    { label: "Today", range: { from: today, to: today } },
    future
      ? { label: "Next 7 days", range: { from: today, to: shift(today, 6) } }
      : { label: "Last 7 days", range: { from: shift(today, -6), to: today } },
    { label: "This month", range: { from: monthStart, to: monthEnd } },
    ...(future
      ? []
      : [
          {
            label: "Last month",
            range: { from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
          },
        ]),
  ];
}

export function DateRangePicker({
  value,
  onValueChange,
  label,
  future = false,
  className,
}: DateRangePickerProps) {
  const [open, setOpen] = React.useState(false);
  // First of the two clicks. The filter only changes once both are known.
  const [anchor, setAnchor] = React.useState<string | null>(null);
  const hasValue = Boolean(value.from || value.to);

  const apply = (range: DateRange) => {
    setAnchor(null);
    setOpen(false);
    onValueChange(range);
  };
  const text = !hasValue
    ? "Any date"
    : value.from === value.to
      ? dayLabel(value.from)
      : `${value.from ? dayLabel(value.from) : "…"} – ${value.to ? dayLabel(value.to) : "…"}`;

  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setAnchor(null);
        }}
      >
        <PopoverTrigger
          type="button"
          aria-label={`${label}: ${text}`}
          className={cn(triggerClass, hasValue && "pr-9")}
        >
          <span className="truncate">
            <span className="text-muted-foreground">{label}: </span>
            {text}
          </span>
          {!hasValue && <CalendarDays className="h-4 w-4 shrink-0 opacity-50" />}
        </PopoverTrigger>
        <PopoverContent>
          <div className="flex max-w-[19rem] flex-wrap gap-1 border-b p-2">
            {presets(future).map((p) => (
              <button
                key={p.label}
                type="button"
                className={cn(footerButton, "border")}
                onClick={() => apply(p.range)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <Calendar
            mode="range"
            autoFocus
            today={parseDay(todayInputValue())}
            selected={
              anchor
                ? { from: parseDay(anchor), to: parseDay(anchor) }
                : { from: parseDay(value.from), to: parseDay(value.to || value.from) }
            }
            defaultMonth={parseDay(value.from || value.to || todayInputValue())}
            onDayClick={(date) => {
              const day = toDay(date);
              if (anchor === null) setAnchor(day);
              else apply(day < anchor ? { from: day, to: anchor } : { from: anchor, to: day });
            }}
          />
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">
            {anchor ? `From ${dayLabel(anchor)}. Now pick the last day.` : "Pick the first day."}
          </p>
        </PopoverContent>
      </Popover>
      {hasValue && (
        <button
          type="button"
          aria-label={`Clear ${label}`}
          onClick={() => onValueChange({ from: "", to: "" })}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
