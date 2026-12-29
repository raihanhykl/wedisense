"use client";

/**
 * Hand over a unit as an RTO (Rent-To-Own) contract.
 *
 * Usually opened for an RTO booking on the day the customer collects: the
 * customer and sales come from the booking and may be corrected. For a ready
 * unit without a booking the fields start blank.
 */

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, Textarea } from "@/components/ui/input";
import { DatePicker, DateTimePicker } from "@/components/ui/date-picker";
import { PeoplePicker } from "@/components/sms/orders/pickers";
import { newIdempotencyKey, smsPost, smsErrorMessage } from "@/lib/sms/client";
import {
  nowDateTimeInputValue,
  wibDateTimeInputToIso,
  todayInputValue,
} from "@/lib/sms/labels";
import type { CreateRtoContractResult } from "@/lib/sms/rto-types";

export interface HandoverRtoDialogProps {
  unitId: string;
  unitVin: string;
  /** The RTO booking being handed over, if there is one. */
  booking?: {
    customerName: string;
    customerPhone?: string | null;
    salesUserId: string | null;
    salesName: string | null;
  };
  onClose: () => void;
  onSuccess: (result: CreateRtoContractResult) => void;
}

export function HandoverRtoDialog({
  unitId,
  unitVin,
  booking,
  onClose,
  onSuccess,
}: HandoverRtoDialogProps) {
  const [idempotencyKey] = useState(() => newIdempotencyKey());

  const [vinConfirmed, setVinConfirmed] = useState(false);

  // Contract fields
  const [contractNumber, setContractNumber] = useState("");
  const [customerName, setCustomerName] = useState(booking?.customerName ?? "");
  const [customerPhone, setCustomerPhone] = useState(booking?.customerPhone ?? "");
  const [customerIdNumber, setCustomerIdNumber] = useState("");
  const [startDate, setStartDate] = useState(todayInputValue());
  const [handoverAt, setHandoverAt] = useState(nowDateTimeInputValue());
  const [notes, setNotes] = useState("");

  // Sales user picker
  const [salesUserId, setSalesUserId] = useState(booking?.salesUserId ?? "");
  const [salesName, setSalesName] = useState(booking?.salesName ?? "");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vinConfirmed) {
      setError("Check the VIN on the frame first, then tick the confirmation box.");
      return;
    }
    if (!contractNumber.trim()) {
      setError("Contract number is required.");
      return;
    }
    if (!salesUserId) {
      setError("Please select a sales person.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await smsPost<CreateRtoContractResult>(
        "/api/sms/rto-contracts",
        {
          unitId,
          vinConfirmed: true,
          contractNumber: contractNumber.trim(),
          salesUserId,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || undefined,
          customerIdNumber: customerIdNumber.trim() || undefined,
          startDate,
          handoverAt: handoverAt ? wibDateTimeInputToIso(handoverAt) : undefined,
          notes: notes.trim() || undefined,
        },
        idempotencyKey,
      );
      toast.success(`RTO contract ${result.contractNumber} created for VIN ${unitVin}.`);
      onSuccess(result);
    } catch (err) {
      setError(smsErrorMessage(err, "Failed to create RTO contract."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="max-w-lg">
        <div className="border-b px-5 py-4">
          <DialogTitle>Hand over as RTO</DialogTitle>
          <p className="mt-0.5 font-mono text-sm text-muted-foreground">{unitVin}</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
            {/* VIN check */}
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
              <label className="flex cursor-pointer items-start gap-3">
                <Checkbox
                  checked={vinConfirmed}
                  onCheckedChange={setVinConfirmed}
                  className="mt-0.5"
                  data-tour="sms-rto-handover-vin-check"
                />
                <span className="text-sm text-amber-900">
                  The VIN on the frame matches{" "}
                  <span className="whitespace-nowrap font-mono font-semibold">{unitVin}</span>
                </span>
              </label>
            </div>

            {/* Contract number */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Contract number <span className="text-destructive">*</span>
              </label>
              <Input
                required
                minLength={1}
                maxLength={100}
                value={contractNumber}
                onChange={(e) => setContractNumber(e.target.value)}
                placeholder="e.g. RTO-2026-00123"
                className="font-mono uppercase placeholder:normal-case"
                autoFocus
              />
              <p className="mt-0.5 text-xs text-muted-foreground">
                Type the contract number exactly as it appears on the document.
              </p>
            </div>

            {/* Customer name */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Customer name <span className="text-destructive">*</span>
              </label>
              <Input
                required
                minLength={1}
                maxLength={255}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Full name"
              />
            </div>

            {/* Customer phone */}
            <div>
              <label className="mb-1 block text-sm font-medium">Customer phone (optional)</label>
              <Input
                type="tel"
                maxLength={50}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="e.g. 08123456789"
              />
            </div>

            {/* Customer ID number */}
            <div>
              <label className="mb-1 block text-sm font-medium">Customer ID number (optional)</label>
              <Input
                maxLength={100}
                value={customerIdNumber}
                onChange={(e) => setCustomerIdNumber(e.target.value)}
                placeholder="NIK / KTP number"
              />
              {booking && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Leave empty to keep the number recorded on the booking.
                </p>
              )}
            </div>

            {/* Sales person */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Sales person <span className="text-destructive">*</span>
              </label>
              <PeoplePicker
                label="Sales person"
                value={salesUserId ? { id: salesUserId, name: salesName } : null}
                onSelect={(person) => {
                  setSalesUserId(person?.id ?? "");
                  setSalesName(person?.name ?? "");
                }}
              />
            </div>

            {/* Start date */}
            <div>
              <label className="mb-1 block text-sm font-medium">
                Contract start date <span className="text-destructive">*</span>
              </label>
              <DatePicker
                value={startDate}
                onValueChange={setStartDate}
                max={todayInputValue()}
                aria-label="Contract start date"
                required
              />
            </div>

            {/* Handover time */}
            <div>
              <label className="mb-1 block text-sm font-medium">Handover time (WIB)</label>
              <DateTimePicker
                value={handoverAt}
                onValueChange={setHandoverAt}
                max={nowDateTimeInputValue()}
                aria-label="Handover time (WIB)"
              />
              <p className="mt-0.5 text-xs text-muted-foreground">
                Defaults to now. Cannot be in the future.
              </p>
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1 block text-sm font-medium">Notes (optional)</label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={2000}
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
              disabled={submitting || !vinConfirmed}
              data-tour="sms-rto-handover-submit"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? "Creating…" : "Hand over as RTO"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
