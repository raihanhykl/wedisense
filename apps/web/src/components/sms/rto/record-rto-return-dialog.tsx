"use client";

/**
 * Record the physical return of an RTO motorcycle to the responsible showroom.
 *
 * This creates a PENDING inspection and keeps the contract OPEN — the contract
 * must be explicitly closed after the inspection passes (or regardless of
 * inspection outcome, as an administrative act).
 */

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DateTimePicker } from "@/components/ui/date-picker";
import { SelectField } from "@/components/ui/select-field";
import { Input, Textarea } from "@/components/ui/input";
import { newIdempotencyKey, smsPut, smsErrorMessage } from "@/lib/sms/client";
import {
  nowDateTimeInputValue,
  wibDateTimeInputToIso,
  VEHICLE_CONDITION_LABEL,
  type VehicleCondition,
} from "@/lib/sms/labels";
import type { RtoReturnResult } from "@/lib/sms/rto-types";

type ReturnKind = "RETURNED_BY_CUSTOMER" | "REPOSSESSED";

export interface RecordRtoReturnDialogProps {
  contractId: string;
  contractNumber: string;
  unitVin: string;
  onClose: () => void;
  onSuccess: (result: RtoReturnResult) => void;
}

export function RecordRtoReturnDialog({
  contractId,
  contractNumber,
  unitVin,
  onClose,
  onSuccess,
}: RecordRtoReturnDialogProps) {
  const [idempotencyKey] = useState(() => newIdempotencyKey());

  const [returnKind, setReturnKind] = useState<ReturnKind>("RETURNED_BY_CUSTOMER");
  const [condition, setCondition] = useState<VehicleCondition | "">("");
  const [odometer, setOdometer] = useState("");
  const [returnedAt, setReturnedAt] = useState(nowDateTimeInputValue());
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const odometerValue = odometer.trim() ? parseInt(odometer, 10) : undefined;
      const result = await smsPut<RtoReturnResult>(
        `/api/sms/rto-contracts/${contractId}/return`,
        {
          returnKind,
          condition: condition || undefined,
          odometer: odometerValue,
          returnedAt: returnedAt ? wibDateTimeInputToIso(returnedAt) : undefined,
          notes: notes.trim() || undefined,
        },
        idempotencyKey,
      );
      if (result.alreadyDone) {
        toast.info("This return was already recorded.");
      } else {
        toast.success(
          `Return recorded for VIN ${unitVin}. An inspection has been opened — close the contract after the inspection passes.`,
        );
      }
      onSuccess(result);
    } catch (err) {
      setError(smsErrorMessage(err, "Failed to record RTO return."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent>
        <div className="border-b px-5 py-4">
          <DialogTitle>Record RTO return</DialogTitle>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Contract <span className="font-mono font-medium">{contractNumber}</span> · VIN{" "}
            <span className="font-mono font-medium">{unitVin}</span>
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="space-y-4 p-5">
            <div className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-800">
              Recording a return opens an inspection and keeps the contract open. Close the
              contract separately after the inspection result is recorded (or as an
              administrative act when needed).
            </div>

            {/* Return kind */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Return type <span className="text-destructive">*</span>
              </label>
              <div className="flex overflow-hidden rounded-md border">
                {(["RETURNED_BY_CUSTOMER", "REPOSSESSED"] as ReturnKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setReturnKind(kind)}
                    className={`flex-1 px-3 py-2 text-sm font-medium transition-colors ${
                      returnKind === kind
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {kind === "RETURNED_BY_CUSTOMER" ? "Returned by customer" : "Repossessed"}
                  </button>
                ))}
              </div>
            </div>

            {/* Returned at */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Returned at (WIB) <span className="text-destructive">*</span>
              </label>
              <DateTimePicker
                value={returnedAt}
                onValueChange={setReturnedAt}
                max={nowDateTimeInputValue()}
                aria-label="Returned at (WIB)"
                required
              />
            </div>

            {/* Condition */}
            <div>
              <label className="mb-1 block text-sm font-medium">Condition on arrival</label>
              <SelectField
                value={condition}
                onValueChange={(value) => setCondition(value as VehicleCondition | "")}
                options={[
                  { value: "", label: "Not specified" },
                  ...Object.entries(VEHICLE_CONDITION_LABEL).map(([val, label]) => ({ value: val, label })),
                ]}
                aria-label="Condition on arrival"
              />
            </div>

            {/* Odometer */}
            <div>
              <label className="mb-1 block text-sm font-medium">Odometer reading (km)</label>
              <Input
                type="number"
                min="0"
                max="9999999"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="e.g. 12500"
              />
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1 block text-sm font-medium">Notes (optional)</label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="Optional notes about the return…"
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>

          <div className="flex justify-end gap-3 border-t px-5 py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-tour="sms-rto-return-submit"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Recording…" : "Record return"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
