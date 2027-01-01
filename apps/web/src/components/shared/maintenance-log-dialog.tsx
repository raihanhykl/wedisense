"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiGet, apiPost } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import type { MaintenanceScheduleItem } from "@/types/admin";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { nowDateTimeInputValue, wibDateTimeInputToIso } from "@/lib/sms/labels";
import AssetPicker from "@/components/shared/asset-picker";
import { DateTimePicker } from "@/components/ui/date-picker";

// ── Option types ────────────────────────────────────────────────────
interface ScheduleOption {
  id: string;
  title: string;
}

// ── Condition options ───────────────────────────────────────────────
const CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"] as const;

const CONDITION_OPTIONS = CONDITIONS.map((c) => ({ value: c, label: c }));

// ── Zod schema ──────────────────────────────────────────────────────
const logSchema = z.object({
  assetId: z.string().min(1, "Asset is required"),
  maintenanceScheduleId: z.string().optional(),
  performedAt: z.string().min(1, "Performed at is required"),
  description: z.string().min(1, "Description is required"),
  findings: z.string().optional(),
  actionTaken: z.string().optional(),
  cost: z.string().optional(),
  vendorName: z.string().optional(),
  conditionBefore: z.enum(CONDITIONS),
  conditionAfter: z.enum(CONDITIONS),
});

type LogFormValues = z.infer<typeof logSchema>;

// ── Props ───────────────────────────────────────────────────────────
interface MaintenanceLogDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  prefillSchedule?: MaintenanceScheduleItem | null;
}

// ── Component ───────────────────────────────────────────────────────
export default function MaintenanceLogDialog({
  open,
  onClose,
  onSaved,
  prefillSchedule,
}: MaintenanceLogDialogProps) {
  const [schedules, setSchedules] = useState<ScheduleOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<LogFormValues>({
    resolver: zodResolver(logSchema),
    defaultValues: {
      assetId: "",
      maintenanceScheduleId: "",
      performedAt: "",
      description: "",
      findings: "",
      actionTaken: "",
      cost: "",
      vendorName: "",
      conditionBefore: "GOOD",
      conditionAfter: "GOOD",
    },
  });

  const assetId = watch("assetId");

  // Only the chosen asset's schedules can be logged against it.
  useEffect(() => {
    setSchedules([]);
    if (!open || !assetId) return;
    let cancelled = false;
    apiGet<ScheduleOption[]>("/api/maintenance/schedules", { assetId, limit: 100 })
      .then((data) => {
        if (!cancelled) setSchedules(data);
      })
      .catch(() => {
        // The schedule is optional: the log can still be saved without it.
      });
    return () => {
      cancelled = true;
    };
  }, [open, assetId]);

  useEffect(() => {
    if (open) {
      if (prefillSchedule) {
        reset({
          assetId: prefillSchedule.asset.id,
          maintenanceScheduleId: prefillSchedule.id,
          performedAt: nowDateTimeInputValue(),
          description: "",
          findings: "",
          actionTaken: "",
          cost: "",
          vendorName: "",
          conditionBefore: "GOOD",
          conditionAfter: "GOOD",
        });
      } else {
        reset({
          assetId: "",
          maintenanceScheduleId: "",
          performedAt: nowDateTimeInputValue(),
          description: "",
          findings: "",
          actionTaken: "",
          cost: "",
          vendorName: "",
          conditionBefore: "GOOD",
          conditionAfter: "GOOD",
        });
      }
    }
  }, [open, prefillSchedule, reset]);

  const onSubmit = async (data: LogFormValues) => {
    setSubmitting(true);
    setSubmitError("");
    try {
      const payload = {
        ...data,
        performedAt: wibDateTimeInputToIso(data.performedAt),
        maintenanceScheduleId: data.maintenanceScheduleId || undefined,
        findings: data.findings || undefined,
        actionTaken: data.actionTaken || undefined,
        cost: data.cost || undefined,
        vendorName: data.vendorName || undefined,
      };
      await apiPost("/api/maintenance/logs", payload);
      onSaved();
      onClose();
    } catch (err: unknown) {
      setSubmitError(getApiErrorMessage(err, "Failed to create log. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const scheduleOptions = useMemo(
    () => [
      { value: "", label: assetId ? "No schedule" : "Choose the asset first" },
      ...schedules.map((s) => ({ value: s.id, label: s.title })),
      // Shown while the list is still loading.
      ...(prefillSchedule && !schedules.some((s) => s.id === prefillSchedule.id)
        ? [{ value: prefillSchedule.id, label: prefillSchedule.title }]
        : []),
    ],
    [schedules, assetId, prefillSchedule],
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg space-y-4 p-6">
        <DialogTitle>Log Maintenance</DialogTitle>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Asset */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Asset <span className="text-destructive">*</span>
            </label>
            <Controller
              control={control}
              name="assetId"
              render={({ field }) => (
                <AssetPicker
                  value={field.value}
                  onValueChange={(id) => {
                    field.onChange(id);
                    // A schedule belongs to one asset.
                    setValue("maintenanceScheduleId", "");
                  }}
                  current={prefillSchedule?.asset}
                  invalid={!!errors.assetId}
                />
              )}
            />
            {errors.assetId?.message && (
              <p className="mt-1 text-xs text-destructive">
                {errors.assetId.message}
              </p>
            )}
          </div>

          {/* Schedule (optional) */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Schedule (optional)
            </label>
            <Controller
              control={control}
              name="maintenanceScheduleId"
              render={({ field }) => (
                <SelectField
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                  options={scheduleOptions}
                  disabled={!assetId}
                  aria-label="Schedule"
                />
              )}
            />
          </div>

          {/* Performed At */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Performed At
            </label>
            <Controller
              control={control}
              name="performedAt"
              render={({ field }) => (
                <DateTimePicker
                  value={field.value}
                  onValueChange={field.onChange}
                  invalid={!!errors.performedAt}
                />
              )}
            />
            {errors.performedAt?.message && (
              <p className="mt-1 text-xs text-destructive">
                {errors.performedAt.message}
              </p>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Description
            </label>
            <Textarea
              {...register("description")}
              rows={2}
              placeholder="What maintenance was performed..."
            />
            {errors.description?.message && (
              <p className="mt-1 text-xs text-destructive">
                {errors.description.message}
              </p>
            )}
          </div>

          {/* Findings */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Findings (optional)
            </label>
            <Textarea
              {...register("findings")}
              rows={2}
              placeholder="Any findings during maintenance..."
            />
          </div>

          {/* Action Taken */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Action Taken (optional)
            </label>
            <Textarea
              {...register("actionTaken")}
              rows={2}
              placeholder="Actions taken to resolve..."
            />
          </div>

          {/* Condition Before / After */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Condition Before
              </label>
              <Controller
                control={control}
                name="conditionBefore"
                render={({ field }) => (
                  <SelectField
                    value={field.value}
                    onValueChange={field.onChange}
                    options={CONDITION_OPTIONS}
                  />
                )}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                Condition After
              </label>
              <Controller
                control={control}
                name="conditionAfter"
                render={({ field }) => (
                  <SelectField
                    value={field.value}
                    onValueChange={field.onChange}
                    options={CONDITION_OPTIONS}
                  />
                )}
              />
            </div>
          </div>

          {/* Cost */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Cost (optional)
            </label>
            <Input
              type="text"
              {...register("cost")}
              placeholder="e.g. 150000"
            />
          </div>

          {/* Vendor Name */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Vendor Name (optional)
            </label>
            <Input
              type="text"
              {...register("vendorName")}
              placeholder="e.g. PT Servis Jaya"
            />
          </div>

          {submitError && (
            <p className="text-sm text-destructive">{submitError}</p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border px-4 py-2 text-sm hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Log"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
