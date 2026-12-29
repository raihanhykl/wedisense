"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { newIdempotencyKey, smsPost, toSmsError } from "@/lib/sms/client";
import { VinPicker } from "@/components/sms/orders/pickers";
import type { AddLinesResult, BookingConflictDetail, UnitPickerResult } from "@/lib/sms/orders-types";

interface AddUnitsDialogProps {
  orderId: string;
  spkNumber: string;
  showroomId: string;
  onClose: () => void;
  onSuccess: () => void;
}

interface UnitRow {
  rowId: string;
  unit: UnitPickerResult | null;
  conflict: BookingConflictDetail | null;
}

function newRow(): UnitRow {
  return { rowId: crypto.randomUUID(), unit: null, conflict: null };
}

// ── Main dialog ────────────────────────────────────────────────────────

export function AddUnitsDialog({ orderId, spkNumber, showroomId, onClose, onSuccess }: AddUnitsDialogProps) {
  const [idempotencyKey, setIdempotencyKey] = useState(() => newIdempotencyKey());
  const [rows, setRows] = useState<UnitRow[]>([newRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const selectedIds = rows.map((r) => r.unit?.id).filter((id): id is string => !!id);
  const allSelected = rows.every((r) => r.unit !== null);
  const hasConflicts = rows.some((r) => r.conflict !== null);

  const addRow = () => {
    if (rows.length < 20) setRows((prev) => [...prev, newRow()]);
  };

  const removeRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const updateRow = (rowId: string, unit: UnitPickerResult | null) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, unit, conflict: null } : r)),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const unitIds = rows.map((r) => r.unit?.id).filter((id): id is string => !!id);
    if (unitIds.length === 0) return;

    setSubmitting(true);
    setGlobalError(null);
    try {
      const result = await smsPost<AddLinesResult>(
        `/api/sms/orders/${orderId}/lines`,
        { unitIds },
        idempotencyKey,
      );
      toast.success(`${result.addedCount} unit${result.addedCount !== 1 ? "s" : ""} added to ${spkNumber}.`);
      onSuccess();
    } catch (err) {
      const smsErr = toSmsError(err, "Failed to add units.");
      if (smsErr.code === "SMS_BOOKING_CONFLICT") {
        // Map conflict details back to rows
        setIdempotencyKey(newIdempotencyKey());
        const conflicts = smsErr.details as unknown as Array<BookingConflictDetail>;
        setRows((prev) =>
          prev.map((row) => {
            const conflict = conflicts.find((c) => c.unitId === row.unit?.id) ?? null;
            return { ...row, conflict };
          }),
        );
        setGlobalError("One or more units cannot be booked. Fix the highlighted rows and try again.");
      } else {
        setGlobalError(smsErr.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="max-w-lg">
        <div className="border-b px-5 py-4">
          <DialogTitle>Add units to {spkNumber}</DialogTitle>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Only available units at this showroom can be added.
          </p>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="max-h-[60vh] overflow-y-auto p-5">
            <div className="space-y-3">
              {rows.map((row, idx) => (
                <div key={row.rowId} className="flex items-start gap-2">
                  <div className="flex-1">
                    <div className="mb-1 text-xs font-medium text-muted-foreground">
                      Unit {idx + 1}
                    </div>
                    <VinPicker
                      showroomId={showroomId}
                      value={row.unit}
                      excludeIds={selectedIds.filter((id) => id !== row.unit?.id)}
                      conflict={row.conflict}
                      onSelect={(unit) => updateRow(row.rowId, unit)}
                    />
                  </div>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(row.rowId)}
                      className="mt-6 rounded-md border px-2 py-2 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
            {rows.length < 20 && (
              <button
                type="button"
                onClick={addRow}
                className="mt-3 text-sm text-primary hover:underline"
                data-tour="sms-order-add-unit"
              >
                + Add another unit
              </button>
            )}
            {globalError && (
              <p className="mt-3 text-sm text-destructive">{globalError}</p>
            )}
          </div>
          <div className="flex justify-end gap-3 border-t px-5 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !allSelected || selectedIds.length === 0 || hasConflicts}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Adding…" : `Add ${selectedIds.length} unit${selectedIds.length !== 1 ? "s" : ""}`}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
