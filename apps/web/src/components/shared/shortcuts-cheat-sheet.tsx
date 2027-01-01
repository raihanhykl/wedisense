"use client";

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

interface ShortcutEntry {
  keys: string[]; // Each item rendered as a `kbd` chip.
  description: string;
}

interface ShortcutsCheatSheetProps {
  open: boolean;
  onClose: () => void;
  shortcuts: ShortcutEntry[];
}

export default function ShortcutsCheatSheet({
  open,
  onClose,
  shortcuts,
}: ShortcutsCheatSheetProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="space-y-4 p-6">
        <DialogTitle>Keyboard shortcuts</DialogTitle>

        <ul className="space-y-2">
          {shortcuts.map((s, i) => (
            <li key={i} className="flex items-start justify-between gap-3">
              <span className="text-sm text-muted-foreground">
                {s.description}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {s.keys.map((k, ki) => (
                  <kbd
                    key={ki}
                    className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium"
                  >
                    {k}
                  </kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>

        <p className="mt-4 text-[11px] text-muted-foreground">
          Shortcuts are disabled while typing in inputs or text areas.
        </p>
      </DialogContent>
    </Dialog>
  );
}
