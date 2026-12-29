"use client";

import { useState } from "react";
import { toast } from "sonner";
import { apiPut } from "@/lib/api";
import { smsErrorMessage } from "@/lib/sms/client";
import { maxPlannedPickupDate, todayInputValue } from "@/lib/sms/labels";

interface ChangePickupDateDialogProps {
  bookingId: string;
  vin: string;
  customerName: string;
  currentDate: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function ChangePickupDateDialog({
  bookingId,
  vin,
  customerName,
  currentDate,
  onClose,
  onSuccess,
}: ChangePickupDateDialogProps) {
  const today = todayInputValue();
  const current = currentDate?.slice(0, 10) ?? "";

  // An overdue date is no longer a valid choice, so start from today instead.
  const [date, setDate] = useState(current > today ? current : today);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiPut(`/api/sms/rto-bookings/${bookingId}/planned-date`, {
        plannedHandoverDate: date,
      });
      toast.success("Pickup date updated.");
      onSuccess();
    } catch (err) {
      setError(smsErrorMessage(err, "Failed to update the pickup date."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-lg bg-card shadow-xl">
        <div className="border-b px-5 py-4">
          <h2 className="text-base font-semibold">Change pickup date</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {customerName} · <span className="font-mono">{vin}</span>
          </p>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="space-y-4 p-5">
            <div>
              <label htmlFor="rto-new-pickup-date" className="mb-1 block text-sm font-medium">
                Planned pickup date <span className="text-destructive">*</span>
              </label>
              <input
                id="rto-new-pickup-date"
                type="date"
                required
                value={date}
                min={today}
                max={maxPlannedPickupDate()}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <div className="flex justify-end gap-3 border-t px-5 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting || !date}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Save date"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
