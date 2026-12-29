"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { DatePicker, DateTimePicker } from "@/components/ui/date-picker";
import { Input, Textarea } from "@/components/ui/input";
import { newIdempotencyKey, smsPost, smsPut, smsErrorMessage } from "@/lib/sms/client";
import { todayInputValue, INSPECTION_REASON_LABEL, INSPECTION_RESULT_LABEL, VEHICLE_CONDITION_LABEL, wibDateTimeInputToIso, nowDateTimeInputValue } from "@/lib/sms/labels";
import { apiGet } from "@/lib/api";
import type { UnitInspectionSummary, UserOption } from "@/lib/sms/types";

interface StartInspectionProps {
  mode: "start";
  unitId: string;
  onClose: () => void;
  onSuccess: () => void;
}

interface RecordResultProps {
  mode: "result";
  inspection: UnitInspectionSummary;
  onClose: () => void;
  onSuccess: () => void;
}

type InspectionDialogProps = StartInspectionProps | RecordResultProps;

export function InspectionDialog(props: InspectionDialogProps) {
  const [idempotencyKey] = useState(() => newIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start inspection state
  const [reason, setReason] = useState("OTHER");
  const [notes, setNotes] = useState("");
  const [eventDate, setEventDate] = useState(todayInputValue());

  // Record result state
  const [result, setResult] = useState<"PASSED" | "FAILED">("PASSED");
  const [condition, setCondition] = useState("GOOD");
  const [odometer, setOdometer] = useState("");
  const [findings, setFindings] = useState("");
  const [resultNotes, setResultNotes] = useState("");
  const [inspectorUserId, setInspectorUserId] = useState("");
  const [inspectedAt, setInspectedAt] = useState(nowDateTimeInputValue);
  const [resultEventDate, setResultEventDate] = useState(todayInputValue());

  // User options for inspector picker
  const [userOptions, setUserOptions] = useState<UserOption[]>([]);
  useEffect(() => {
    if (props.mode !== "result") return;
    void (async () => {
      try {
        const opts = await apiGet<UserOption[]>("/api/users/options");
        setUserOptions(opts);
      } catch {
        // picker stays empty
      }
    })();
  }, [props.mode]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (props.mode !== "start") return;
    setSubmitting(true);
    setError(null);
    try {
      await smsPost(
        "/api/sms/inspections",
        { unitId: props.unitId, reason, notes: notes || null, eventDate },
        idempotencyKey,
      );
      toast.success("Inspection started.");
      props.onSuccess();
    } catch (err) {
      setError(smsErrorMessage(err, "Failed to start inspection."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (props.mode !== "result") return;
    setSubmitting(true);
    setError(null);
    try {
      await smsPut(
        `/api/sms/inspections/${props.inspection.id}/result`,
        {
          result,
          condition: condition || undefined,
          odometer: odometer ? Number(odometer) : undefined,
          findings: findings || null,
          notes: resultNotes || null,
          inspectorUserId: inspectorUserId || undefined,
          inspectedAt: inspectedAt ? wibDateTimeInputToIso(inspectedAt) : undefined,
          eventDate: resultEventDate,
        },
        idempotencyKey,
      );
      toast.success("Inspection result recorded.");
      props.onSuccess();
    } catch (err) {
      setError(smsErrorMessage(err, "Failed to record inspection result."));
    } finally {
      setSubmitting(false);
    }
  };

  if (props.mode === "start") {
    return (
      <Dialog open onOpenChange={(open) => !open && !submitting && props.onClose()}>
        <DialogContent>
          <div className="border-b px-5 py-4">
            <DialogTitle>Start inspection</DialogTitle>
          </div>
          <form onSubmit={(e) => void handleStart(e)}>
            <div className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-sm font-medium">Reason</label>
                <SelectField
                  value={reason}
                  onValueChange={setReason}
                  options={Object.entries(INSPECTION_REASON_LABEL).map(([k, v]) => ({
                    value: k,
                    label: v,
                  }))}
                  aria-label="Reason"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Event date</label>
                <DatePicker
                  value={eventDate}
                  onValueChange={setEventDate}
                  max={todayInputValue()}
                  aria-label="Event date"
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
                onClick={props.onClose}
                className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                data-tour="sms-inspection-start"
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {submitting ? "Starting…" : "Start inspection"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  }

  // Record result
  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && props.onClose()}>
      <DialogContent className="max-w-lg">
        <div className="border-b px-5 py-4">
          <DialogTitle>Record inspection result</DialogTitle>
          <p className="mt-0.5 text-xs text-muted-foreground capitalize">
            {INSPECTION_REASON_LABEL[props.inspection.reason] ?? props.inspection.reason}
          </p>
        </div>
        <form onSubmit={(e) => void handleRecord(e)}>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium">Result</label>
                <SelectField
                  value={result}
                  onValueChange={(value) => setResult(value as "PASSED" | "FAILED")}
                  options={Object.entries(INSPECTION_RESULT_LABEL)
                    .filter(([k]) => k !== "PENDING").map(([k, v]) => ({ value: k, label: v }))}
                  aria-label="Result"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Condition</label>
                <SelectField
                  value={condition}
                  onValueChange={setCondition}
                  options={Object.entries(VEHICLE_CONDITION_LABEL).map(([k, v]) => ({
                    value: k,
                    label: v,
                  }))}
                  aria-label="Condition"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Odometer (km, optional)</label>
              <Input
                type="number"
                min={0}
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="e.g. 12500"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                Findings {result === "FAILED" && <span className="text-destructive">*</span>}
              </label>
              <Textarea
                value={findings}
                onChange={(e) => setFindings(e.target.value)}
                rows={3}
                required={result === "FAILED"}
                placeholder={result === "FAILED" ? "Required when failed" : "Optional"}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Notes (optional)</label>
              <Textarea
                value={resultNotes}
                onChange={(e) => setResultNotes(e.target.value)}
                rows={2}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Inspector (optional)</label>
              <SelectField
                value={inspectorUserId}
                onValueChange={setInspectorUserId}
                options={[
                  { value: "", label: "— not specified —" },
                  ...userOptions.map((u) => ({ value: u.id, label: `${u.name}${u.employeeId ? ` (${u.employeeId})` : ""}` })),
                ]}
                aria-label="Inspector (optional)"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Inspected at</label>
              <DateTimePicker
                value={inspectedAt}
                onValueChange={setInspectedAt}
                max={todayInputValue()}
                aria-label="Inspected at"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Event date</label>
              <DatePicker
                value={resultEventDate}
                onValueChange={setResultEventDate}
                max={todayInputValue()}
                aria-label="Event date"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <div className="flex justify-end gap-3 border-t px-5 py-4">
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-tour="sms-inspection-record"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Save result"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
