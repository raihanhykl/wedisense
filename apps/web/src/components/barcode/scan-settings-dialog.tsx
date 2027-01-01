"use client";

import { Settings } from "lucide-react";
import { useScanSettings } from "@/lib/scan-settings";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

interface ScanSettingsDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Per-user scan preferences modal. Two toggles today (sound + vibrate) —
 * room to grow later (default scan mode, batch cooldown, etc.). Writes
 * to localStorage via the useScanSettings hook so changes are immediately
 * picked up by triggerScanFeedback on the next decode.
 */
export default function ScanSettingsDialog({
  open,
  onClose,
}: ScanSettingsDialogProps) {
  const [settings, setSettings] = useScanSettings();

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4 text-muted-foreground" />
          <DialogTitle>Scan settings</DialogTitle>
        </div>

        <div className="space-y-4">
          <ToggleRow
            label="Sound"
            description="Play a short beep when a barcode is captured."
            checked={settings.soundEnabled}
            onChange={(v) => setSettings({ ...settings, soundEnabled: v })}
          />
          <ToggleRow
            label="Vibration"
            description="Vibrate the device on capture (Android only)."
            checked={settings.vibrateEnabled}
            onChange={(v) => setSettings({ ...settings, vibrateEnabled: v })}
          />
        </div>

        <div className="flex justify-end border-t pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Done
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Inline toggle row ────────────────────────────────────────────────

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
          checked ? "bg-primary" : "bg-muted",
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition-transform",
            checked ? "translate-x-5" : "translate-x-0",
          )}
        />
      </button>
    </div>
  );
}
