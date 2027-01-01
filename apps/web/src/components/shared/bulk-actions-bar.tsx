"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  X,
  MapPin,
  UserCircle,
  Wrench,
  Printer,
  Trash2,
} from "lucide-react";
import { apiPost } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import { cn } from "@/lib/utils";
import LocationTreePicker, { ASSET_LEVELS } from "./location-tree-picker";
import UserPicker from "@/components/shared/user-picker";
import { SelectField } from "@/components/ui/select-field";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

// Backend's BulkActionResult shape. Kept in sync with apps/api/src/modules/
// assets/service.ts — only the fields the UI surfaces.
interface BulkActionResult {
  succeeded: string[];
  skipped: Array<{ assetId: string; reason: string }>;
  failed: Array<{ assetId: string; reason: string }>;
}

const CONDITION_VALUES = [
  "NEW",
  "GOOD",
  "FAIR",
  "POOR",
  "DAMAGED",
] as const;
type Condition = (typeof CONDITION_VALUES)[number];

const CONDITION_OPTIONS = CONDITION_VALUES.map((c) => ({ value: c, label: c }));

interface BulkActionsBarProps {
  /** Currently-selected asset IDs from the parent table. */
  selectedIds: string[];
  /** Clear selection (called on Cancel + after a successful action). */
  onClearSelection: () => void;
  /** Re-fetch the underlying list after a mutation that changed data. */
  onMutated: () => void;
  /** Open the existing PrintDialog with the current selection. */
  onPrint: () => void;
  /** Permission gates passed in so the bar reflects what the user can do. */
  canUpdate: boolean;
  canDelete: boolean;
  canPrint: boolean;
}

type ActiveDialog =
  | { kind: "move" }
  | { kind: "assign" }
  | { kind: "condition" }
  | { kind: "delete" }
  | null;

export default function BulkActionsBar({
  selectedIds,
  onClearSelection,
  onMutated,
  onPrint,
  canUpdate,
  canDelete,
  canPrint,
}: BulkActionsBarProps) {
  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const [busy, setBusy] = useState(false);

  if (selectedIds.length === 0) return null;

  // Toast-and-summarise helper. Every bulk endpoint returns the same shape,
  // so the surfacing logic is shared.
  const reportResult = (
    result: BulkActionResult,
    actionLabel: string,
  ) => {
    const ok = result.succeeded.length;
    const skip = result.skipped.length;
    const fail = result.failed.length;
    if (fail === 0 && skip === 0) {
      toast.success(`${actionLabel}: ${ok} asset${ok === 1 ? "" : "s"} updated.`);
    } else {
      if (fail > 0) {
        console.warn(`${actionLabel} failures:`, result.failed);
      }
      toast.warning(
        `${actionLabel}: ${ok} updated, ${skip} skipped, ${fail} failed.`,
      );
    }
  };

  const runAction = async <T,>(
    promise: Promise<T>,
    actionLabel: string,
    extract: (r: T) => BulkActionResult,
  ) => {
    setBusy(true);
    try {
      const r = await promise;
      reportResult(extract(r), actionLabel);
      setDialog(null);
      onClearSelection();
      onMutated();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `${actionLabel} failed`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 md:left-[calc(50%+8rem)] items-center gap-1 rounded-lg border bg-card px-3 py-2 shadow-lg"
        data-tour="bulk-actions-bar"
      >
        <span className="mr-2 text-sm font-medium">
          {selectedIds.length} selected
        </span>

        <button
          type="button"
          onClick={onClearSelection}
          className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          title="Clear selection (Esc)"
        >
          <X className="h-4 w-4" />
        </button>

        <span className="mx-1 h-6 w-px bg-border" />

        {canUpdate && (
          <ActionButton
            icon={<MapPin className="h-4 w-4" />}
            label="Move"
            onClick={() => setDialog({ kind: "move" })}
          />
        )}
        {canUpdate && (
          <ActionButton
            icon={<UserCircle className="h-4 w-4" />}
            label="Assign"
            onClick={() => setDialog({ kind: "assign" })}
          />
        )}
        {canUpdate && (
          <ActionButton
            icon={<Wrench className="h-4 w-4" />}
            label="Condition"
            onClick={() => setDialog({ kind: "condition" })}
          />
        )}
        {canPrint && (
          <ActionButton
            icon={<Printer className="h-4 w-4" />}
            label="Print"
            onClick={() => onPrint()}
          />
        )}
        {canDelete && (
          <ActionButton
            icon={<Trash2 className="h-4 w-4" />}
            label="Delete"
            danger
            onClick={() => setDialog({ kind: "delete" })}
          />
        )}
      </div>

      {/* Move location */}
      <Dialog
        open={dialog?.kind === "move"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="space-y-4 p-6">
          <DialogTitle>Move to location</DialogTitle>
          <MoveLocationBody
            count={selectedIds.length}
            onCancel={() => setDialog(null)}
            onConfirm={(toLocationId) =>
              void runAction(
                apiPost<BulkActionResult>("/api/assets/bulk-move-location", {
                  assetIds: selectedIds,
                  toLocationId,
                }),
                "Move location",
                (r) => r,
              )
            }
            busy={busy}
          />
        </DialogContent>
      </Dialog>

      {/* Assign user */}
      <Dialog
        open={dialog?.kind === "assign"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="space-y-4 p-6">
          <DialogTitle>Assign / unassign</DialogTitle>
          <AssignUserBody
            count={selectedIds.length}
            onCancel={() => setDialog(null)}
            onConfirm={(toUserId) =>
              void runAction(
                apiPost<BulkActionResult>("/api/assets/bulk-assign-user", {
                  assetIds: selectedIds,
                  toUserId,
                }),
                toUserId ? "Assign" : "Unassign",
                (r) => r,
              )
            }
            busy={busy}
          />
        </DialogContent>
      </Dialog>

      {/* Change condition */}
      <Dialog
        open={dialog?.kind === "condition"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="space-y-4 p-6">
          <DialogTitle>Change condition</DialogTitle>
          <ChangeConditionBody
            count={selectedIds.length}
            onCancel={() => setDialog(null)}
            onConfirm={(condition) =>
              void runAction(
                apiPost<BulkActionResult>("/api/assets/bulk-change-condition", {
                  assetIds: selectedIds,
                  condition,
                }),
                "Change condition",
                (r) => r,
              )
            }
            busy={busy}
          />
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog
        open={dialog?.kind === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="space-y-4 p-6">
          <DialogTitle>Delete selected assets?</DialogTitle>
          <DeleteConfirmBody
            count={selectedIds.length}
            onCancel={() => setDialog(null)}
            onConfirm={() =>
              void runAction(
                apiPost<BulkActionResult>("/api/assets/bulk-delete", {
                  assetIds: selectedIds,
                }),
                "Delete",
                (r) => r,
              )
            }
            busy={busy}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Internal: action button ───────────────────────────────────────────
function ActionButton({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium",
        danger
          ? "text-red-600 hover:bg-red-50"
          : "hover:bg-accent",
      )}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

// ── Dialog bodies ─────────────────────────────────────────────────────

function MoveLocationBody({
  count,
  busy,
  onCancel,
  onConfirm,
}: {
  count: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (locationId: string) => void;
}) {
  const [locationId, setLocationId] = useState<string | null>(null);
  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        All {count} selected assets will be moved. Each gets a
        LOCATION_TRANSFER movement record.
      </p>
      <LocationTreePicker
        value={locationId}
        onChange={setLocationId}
        levels={ASSET_LEVELS}
        placeholder="Select target location..."
      />
      <DialogActions
        onCancel={onCancel}
        confirmLabel="Move"
        confirmDisabled={!locationId || busy}
        onConfirm={() => locationId && onConfirm(locationId)}
        busy={busy}
      />
    </div>
  );
}

function AssignUserBody({
  count,
  busy,
  onCancel,
  onConfirm,
}: {
  count: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (userId: string | null) => void;
}) {
  // null = nothing chosen yet, "" = "Unassign", otherwise an employee id.
  const [selection, setSelection] = useState<string | null>(null);

  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        All {count} selected assets will be re-assigned. Picking
        &quot;Unassign&quot; clears the assignee and flips status to IDLE.
      </p>
      <UserPicker
        // No option has this value, so the placeholder shows until a choice is made.
        value={selection ?? "not-chosen"}
        onValueChange={setSelection}
        placeholder="Choose an employee or unassign"
        noneLabel="Unassign (clear assignee)"
        aria-label="Select user or action"
      />
      <DialogActions
        onCancel={onCancel}
        confirmLabel={selection === "" ? "Unassign" : "Assign"}
        confirmDisabled={selection === null || busy}
        onConfirm={() => onConfirm(selection || null)}
        busy={busy}
      />
    </div>
  );
}

function ChangeConditionBody({
  count,
  busy,
  onCancel,
  onConfirm,
}: {
  count: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (condition: Condition) => void;
}) {
  const [condition, setCondition] = useState<Condition | "">("");
  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        All {count} selected assets will have their physical condition updated.
        No movement record is created — condition is metadata, not a transfer.
      </p>
      <SelectField
        value={condition}
        onValueChange={(v) => setCondition(v as Condition)}
        options={CONDITION_OPTIONS}
        placeholder="Select condition..."
        aria-label="Condition"
      />
      <DialogActions
        onCancel={onCancel}
        confirmLabel="Update"
        confirmDisabled={!condition || busy}
        onConfirm={() => condition && onConfirm(condition)}
        busy={busy}
      />
    </div>
  );
}

function DeleteConfirmBody({
  count,
  busy,
  onCancel,
  onConfirm,
}: {
  count: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div>
      <p className="mb-2 text-sm">
        Soft-delete {count} asset{count === 1 ? "" : "s"}. They&apos;ll stop
        appearing in lists but their history is preserved.
      </p>
      <p className="text-xs text-muted-foreground">
        Assets with movement history (other than INITIAL) must be set to
        DISPOSED or LOST first. Those will be reported as failures rather
        than deleted silently.
      </p>
      <DialogActions
        onCancel={onCancel}
        confirmLabel="Delete"
        confirmDisabled={busy}
        confirmDanger
        onConfirm={onConfirm}
        busy={busy}
      />
    </div>
  );
}

function DialogActions({
  onCancel,
  onConfirm,
  confirmLabel,
  confirmDisabled,
  confirmDanger,
  busy,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  confirmDisabled?: boolean;
  confirmDanger?: boolean;
  busy: boolean;
}) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
      >
        Cancel
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={confirmDisabled}
        className={cn(
          "rounded-md px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50",
          confirmDanger
            ? "bg-red-600 hover:bg-red-700"
            : "bg-primary hover:bg-primary/90",
        )}
      >
        {busy ? "Working..." : confirmLabel}
      </button>
    </div>
  );
}
