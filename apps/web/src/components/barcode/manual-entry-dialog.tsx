"use client";

import { useEffect, useRef, useState } from "react";
import { Keyboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface ManualEntryDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called with the trimmed value when the user submits. */
  onSubmit: (value: string) => void;
}

/**
 * Manual barcode entry — modal text input for cases where:
 *   - camera access denied / unavailable
 *   - barcode physically unreadable (glare, damage)
 *   - desktop user without a hardware scanner (Tier 5 will add wedge
 *     detection; until then this is the universal fallback)
 *
 * Submits the trimmed input through the same `handleScan` pipeline as the
 * camera flow — same 3-tier resolution (location URL / asset barcode / EAN
 * lookup) applies. The input field auto-focuses on open so hardware
 * keyboard-wedge scanners that emulate keyboard input land here too.
 */
export default function ManualEntryDialog({
  open,
  onClose,
  onSubmit,
}: ManualEntryDialogProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-focus the input every time the dialog opens. Wrapped in a tiny
  // timeout because Safari ignores focus() calls that fire in the same
  // tick as visibility transitions.
  useEffect(() => {
    if (!open) {
      // Reset state on close so the next open is clean.
      setValue("");
      return;
    }
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [open]);

  const trimmed = value.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-2">
          <Keyboard className="h-4 w-4 text-muted-foreground" />
          <DialogTitle data-tour="manual-entry-title">
            Enter barcode manually
          </DialogTitle>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="manual-entry-input"
              className="mb-1 block text-sm font-medium"
            >
              Barcode value
            </label>
            <Input
              id="manual-entry-input"
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Type or paste the barcode value…"
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
            />
            <p className="mt-2 text-xs text-muted-foreground">
              Accepts asset barcodes (e.g. WDS-IT-2024-00001 or
              WDS-IT/NB-2026-00001), 13-digit EANs, or pasted location URLs.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!trimmed}
              className={cn(
                "rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground",
                "hover:bg-primary/90 disabled:opacity-50",
              )}
            >
              Look up
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
