"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiPost, apiPut } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import { cn } from "@/lib/utils";
import type { MaintenanceScheduleItem } from "@/types/admin";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import AssetPicker from "@/components/shared/asset-picker";
import UserPicker from "@/components/shared/user-picker";
import { DatePicker } from "@/components/ui/date-picker";

// ── Frequency types ─────────────────────────────────────────────────
const FREQUENCY_TYPES = [
  "ONE_TIME",
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
] as const;

const FREQUENCY_OPTIONS = FREQUENCY_TYPES.map((ft) => ({
  value: ft,
  label: ft.replace(/_/g, " "),
}));

// ── Zod schema ──────────────────────────────────────────────────────
const scheduleSchema = z.object({
  assetId: z.string().min(1, "Asset is required"),
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  frequencyType: z.enum(FREQUENCY_TYPES),
  nextDueDate: z.string().min(1, "Next due date is required"),
  assignedToUserId: z.string().optional(),
  isActive: z.boolean(),
});

type ScheduleFormValues = z.infer<typeof scheduleSchema>;

// ── Props ───────────────────────────────────────────────────────────
interface MaintenanceScheduleDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  schedule?: MaintenanceScheduleItem | null;
}

// ── Component ───────────────────────────────────────────────────────
export default function MaintenanceScheduleDialog({
  open,
  onClose,
  onSaved,
  schedule,
}: MaintenanceScheduleDialogProps) {
  const isEdit = !!schedule;
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<ScheduleFormValues>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: {
      assetId: "",
      title: "",
      description: "",
      frequencyType: "MONTHLY",
      nextDueDate: "",
      assignedToUserId: "",
      isActive: true,
    },
  });

  useEffect(() => {
    if (open) {
      if (schedule) {
        reset({
          assetId: schedule.asset.id,
          title: schedule.title,
          description: schedule.description ?? "",
          frequencyType: schedule.frequencyType as ScheduleFormValues["frequencyType"],
          nextDueDate: schedule.nextDueDate.split("T")[0],
          assignedToUserId: schedule.assignedTo?.id ?? "",
          isActive: schedule.isActive,
        });
      } else {
        reset({
          assetId: "",
          title: "",
          description: "",
          frequencyType: "MONTHLY",
          nextDueDate: "",
          assignedToUserId: "",
          isActive: true,
        });
      }
    }
  }, [open, schedule, reset]);

  const onSubmit = async (data: ScheduleFormValues) => {
    setSubmitting(true);
    setSubmitError("");
    try {
      const payload = {
        ...data,
        assignedToUserId: data.assignedToUserId || null,
        description: data.description || undefined,
      };
      if (isEdit) {
        await apiPut(`/api/maintenance/schedules/${schedule.id}`, payload);
      } else {
        await apiPost("/api/maintenance/schedules", payload);
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setSubmitError(getApiErrorMessage(err,
        isEdit
          ? "Failed to update schedule. Please try again."
          : "Failed to create schedule. Please try again.",
      ));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg space-y-4 p-6">
        <DialogTitle>
          {isEdit ? "Edit Schedule" : "New Maintenance Schedule"}
        </DialogTitle>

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
                  onValueChange={field.onChange}
                  current={schedule?.asset}
                  // The server does not move a schedule to another asset.
                  disabled={isEdit}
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

          {/* Title */}
          <div>
            <label className="mb-1 block text-sm font-medium">Title</label>
            <Input
              type="text"
              {...register("title")}
              placeholder="e.g. Monthly oil change"
            />
            {errors.title?.message && (
              <p className="mt-1 text-xs text-destructive">
                {errors.title.message}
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
              placeholder="Optional description..."
            />
          </div>

          {/* Frequency Type */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Frequency
            </label>
            <Controller
              control={control}
              name="frequencyType"
              render={({ field }) => (
                <SelectField
                  value={field.value}
                  onValueChange={field.onChange}
                  options={FREQUENCY_OPTIONS}
                />
              )}
            />
          </div>

          {/* Next Due Date */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Next Due Date
            </label>
            <Controller
              control={control}
              name="nextDueDate"
              render={({ field }) => (
                <DatePicker
                  value={field.value}
                  onValueChange={field.onChange}
                  invalid={!!errors.nextDueDate}
                />
              )}
            />
            {errors.nextDueDate?.message && (
              <p className="mt-1 text-xs text-destructive">
                {errors.nextDueDate.message}
              </p>
            )}
          </div>

          {/* Assigned To */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Assigned To (optional)
            </label>
            <Controller
              control={control}
              name="assignedToUserId"
              render={({ field }) => (
                <UserPicker
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                  current={schedule?.assignedTo}
                  noneLabel="Nobody"
                  aria-label="Assigned to"
                />
              )}
            />
          </div>

          {/* Is Active */}
          <div className="flex items-center gap-2">
            <Controller
              control={control}
              name="isActive"
              render={({ field }) => (
                <button
                  type="button"
                  role="switch"
                  aria-checked={field.value}
                  onClick={() => field.onChange(!field.value)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
                    field.value ? "bg-primary" : "bg-muted",
                  )}
                >
                  <span
                    className={cn(
                      "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg transition-transform",
                      field.value ? "translate-x-5" : "translate-x-0",
                    )}
                  />
                </button>
              )}
            />
            <label className="text-sm font-medium">Active</label>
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
              {submitting
                ? isEdit
                  ? "Saving..."
                  : "Creating..."
                : isEdit
                  ? "Save Changes"
                  : "Create Schedule"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
