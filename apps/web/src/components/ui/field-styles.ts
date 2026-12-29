/** Look shared by every form control, so inputs and pickers line up. */
export const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground hover:border-foreground/25 focus-visible:border-ring/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60";

/** A picker's button: same box as an input, value on the left, icon on the right. */
export const triggerClass = `${fieldClass} h-[38px] items-center justify-between gap-2 text-left data-[state=open]:border-ring/60 data-[state=open]:ring-2 data-[state=open]:ring-ring/20`;

export const popClass =
  "z-50 rounded-md border bg-popover text-popover-foreground shadow-lg outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95";
