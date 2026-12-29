"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { DatePicker, DateTimePicker } from "@/components/ui/date-picker";
import { PeoplePicker } from "@/components/sms/orders/pickers";
import { newIdempotencyKey, smsPost, smsErrorMessage } from "@/lib/sms/client";
import { nowDateTimeInputValue, wibDateTimeInputToIso } from "@/lib/sms/labels";
import type { ShowLoanRow } from "@/lib/sms/show-loans-types";

interface DispatchShowUnitDialogProps {
  unitId: string;
  unitVin: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function DispatchShowUnitDialog({
  unitId,
  unitVin,
  onClose,
  onSuccess,
}: DispatchShowUnitDialogProps) {
  const [idempotencyKey] = useState(() => newIdempotencyKey());

  // Form fields
  const [eventName, setEventName] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [picUserId, setPicUserId] = useState("");
  const [dispatchedAt, setDispatchedAt] = useState(nowDateTimeInputValue);
  const [expectedReturnDate, setExpectedReturnDate] = useState("");
  const [notes, setNotes] = useState("");

  // PIC search
  const [picName, setPicName] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!picUserId) {
      setError("Please select a person in charge.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await smsPost<ShowLoanRow>(
        "/api/sms/show-loans",
        {
          unitId,
          eventName,
          eventLocation,
          picUserId,
          dispatchedAt: dispatchedAt ? wibDateTimeInputToIso(dispatchedAt) : undefined,
          expectedReturnDate,
          notes: notes || undefined,
        },
        idempotencyKey,
      );
      toast.success(`${unitVin} dispatched to event.`);
      onSuccess();
    } catch (err) {
      setError(smsErrorMessage(err, "Failed to dispatch unit."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="max-w-lg">
        <div className="border-b px-5 py-4">
          <DialogTitle>Send to show event</DialogTitle>
          <p className="mt-0.5 text-sm text-muted-foreground font-mono">{unitVin}</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
            {/* Event name */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Event name <span className="text-destructive">*</span>
              </label>
              <Input
                required
                minLength={2}
                maxLength={120}
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                placeholder="e.g. Jakarta Motor Show 2026"
              />
            </div>

            {/* Event location */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Event location <span className="text-destructive">*</span>
              </label>
              <Input
                required
                minLength={2}
                maxLength={200}
                value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)}
                placeholder="e.g. JIExpo Kemayoran, Jakarta"
              />
            </div>

            {/* PIC */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Person in charge (PIC) <span className="text-destructive">*</span>
              </label>
              <PeoplePicker
                label="Person in charge"
                value={picUserId ? { id: picUserId, name: picName } : null}
                onSelect={(person) => {
                  setPicUserId(person?.id ?? "");
                  setPicName(person?.name ?? "");
                }}
              />
            </div>

            {/* Dispatched at */}
            <div>
              <label className="mb-1 block text-sm font-medium">Dispatched at (WIB)</label>
              <DateTimePicker
                value={dispatchedAt}
                onValueChange={setDispatchedAt}
                max={nowDateTimeInputValue()}
                aria-label="Dispatched at (WIB)"
              />
              <p className="mt-0.5 text-xs text-muted-foreground">Defaults to now. Cannot be in the future.</p>
            </div>

            {/* Expected return date */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Planned return date <span className="text-destructive">*</span>
              </label>
              <DatePicker
                value={expectedReturnDate}
                onValueChange={setExpectedReturnDate}
                min={dispatchedAt.slice(0, 10)}
                aria-label="Planned return date"
                required
              />
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1 block text-sm font-medium">Notes (optional)</label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Optional notes…"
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
              data-tour="sms-unit-send-to-show"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Dispatching…" : "Confirm dispatch"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
