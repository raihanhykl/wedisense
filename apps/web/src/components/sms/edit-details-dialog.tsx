"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { smsErrorMessage } from "@/lib/sms/client";
import { apiPut } from "@/lib/api";

interface EditDetailsDialogProps {
  unitId: string;
  currentLicensePlate: string | null;
  currentEngineNumber: string | null;
  currentNotes: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function EditDetailsDialog({
  unitId,
  currentLicensePlate,
  currentEngineNumber,
  currentNotes,
  onClose,
  onSuccess,
}: EditDetailsDialogProps) {
  const [licensePlate, setLicensePlate] = useState(currentLicensePlate ?? "");
  const [engineNumber, setEngineNumber] = useState(currentEngineNumber ?? "");
  const [notes, setNotes] = useState(currentNotes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      // No idempotency key needed for details update per spec
      await apiPut(`/api/sms/units/${unitId}/details`, {
        licensePlate: licensePlate.trim() || null,
        engineNumber: engineNumber.trim() || null,
        notes: notes.trim() || null,
      });
      toast.success("Unit details updated.");
      onSuccess();
    } catch (err) {
      setError(smsErrorMessage(err, "Failed to update details."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent>
        <div className="border-b px-5 py-4">
          <DialogTitle>Edit unit details</DialogTitle>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="space-y-4 p-5">
            <div>
              <label className="mb-1 block text-sm font-medium">License plate (optional)</label>
              <Input
                value={licensePlate}
                onChange={(e) => setLicensePlate(e.target.value)}
                placeholder="e.g. B 1234 ABC"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Engine number (optional)</label>
              <Input
                value={engineNumber}
                onChange={(e) => setEngineNumber(e.target.value)}
                className="font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Notes (optional)</label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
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
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-tour="sms-edit-details"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
