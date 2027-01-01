"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import LocationTreePicker from "@/components/shared/location-tree-picker";
import { apiPost } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import type { ReportItem, ReportType, ReportSchedule } from "@/types/admin";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DatePicker } from "@/components/ui/date-picker";

// ── Schema ──────────────────────────────────────────────────────────
const reportSchema = z.object({
  name: z.string().min(1, "Report name is required"),
  type: z.enum(["ASSET_LIST", "MOVEMENT", "MAINTENANCE", "DEPRECIATION", "AUDIT", "CUSTOM"]),
  format: z.enum(["excel", "pdf"]),
  schedule: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY"]),
  // Simple text-based filter parameters (JSON-compatible)
  paramStartDate: z.string().optional(),
  paramEndDate: z.string().optional(),
  paramStatus: z.string().optional(),
  paramLocationId: z.string().optional(),
  paramNotes: z.string().optional(),
});

type ReportFormValues = z.infer<typeof reportSchema>;

// ── Type options ────────────────────────────────────────────────────
const TYPE_OPTIONS: Array<{ value: ReportType; label: string }> = [
  { value: "ASSET_LIST", label: "Asset List" },
  { value: "MOVEMENT", label: "Movement" },
  { value: "MAINTENANCE", label: "Maintenance" },
  { value: "DEPRECIATION", label: "Depreciation" },
  { value: "AUDIT", label: "Audit" },
  { value: "CUSTOM", label: "Custom" },
];

const SCHEDULE_OPTIONS: Array<{ value: ReportSchedule; label: string }> = [
  { value: "NONE", label: "No schedule" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
];

// ── Page ────────────────────────────────────────────────────────────
export default function NewReportPage() {
  const router = useRouter();
  const [submitError, setSubmitError] = useState("");
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ReportFormValues>({
    resolver: zodResolver(reportSchema),
    defaultValues: {
      name: "",
      type: "ASSET_LIST",
      format: "excel",
      schedule: "NONE",
      paramStartDate: "",
      paramEndDate: "",
      paramStatus: "",
      paramLocationId: "",
      paramNotes: "",
    },
  });

  const selectedType = watch("type");

  const onSubmit = async (values: ReportFormValues) => {
    setSubmitError("");

    // Build parameters object from form fields
    const parameters: Record<string, unknown> = { format: values.format };
    if (values.paramStartDate) parameters.startDate = values.paramStartDate;
    if (values.paramEndDate) parameters.endDate = values.paramEndDate;
    if (values.paramStatus) parameters.status = values.paramStatus;
    if (values.paramLocationId) parameters.locationId = values.paramLocationId;
    if (values.paramNotes) parameters.notes = values.paramNotes;

    try {
      const report = await apiPost<ReportItem>("/api/reports", {
        name: values.name,
        type: values.type,
        parameters,
        schedule: values.schedule === "NONE" ? null : values.schedule,
      });
      router.push(`/admin/reports/${report.id}`);
    } catch (err: unknown) {
      setSubmitError(getApiErrorMessage(err, "Failed to create report. Please try again."));
    }
  };

  return (
    <div className="p-6" data-tour="report-create">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Create Report</h1>
        <Link
          href="/admin/reports"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Back to Reports
        </Link>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="max-w-lg space-y-5"
      >
        {/* Name */}
        <div>
          <label className="mb-1 block text-sm font-medium">
            Report Name <span className="text-destructive">*</span>
          </label>
          <Input
            type="text"
            {...register("name")}
            placeholder="e.g. Monthly Asset Summary"
            data-tour="report-name-input"
          />
          {errors.name?.message && (
            <p className="mt-1 text-xs text-destructive">{errors.name.message}</p>
          )}
        </div>

        {/* Type */}
        <div>
          <label className="mb-1 block text-sm font-medium">
            Report Type <span className="text-destructive">*</span>
          </label>
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <SelectField
                value={field.value}
                onValueChange={(v) => field.onChange(v as ReportType)}
                options={TYPE_OPTIONS}
                data-tour="report-type-select"
              />
            )}
          />
          {errors.type?.message && (
            <p className="mt-1 text-xs text-destructive">{errors.type.message}</p>
          )}
        </div>

        {/* Format */}
        <div>
          <label className="mb-2 block text-sm font-medium">
            Output Format <span className="text-destructive">*</span>
          </label>
          <Controller
            control={control}
            name="format"
            render={({ field }) => (
              <RadioGroup
                value={field.value}
                onValueChange={field.onChange}
                className="flex gap-4"
              >
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <RadioGroupItem value="excel" />
                  Excel (.xlsx)
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <RadioGroupItem value="pdf" />
                  PDF
                </label>
              </RadioGroup>
            )}
          />
        </div>

        {/* Schedule */}
        <div>
          <label className="mb-1 block text-sm font-medium">Schedule</label>
          <Controller
            control={control}
            name="schedule"
            render={({ field }) => (
              <SelectField
                value={field.value}
                onValueChange={(v) => field.onChange(v as ReportSchedule)}
                options={SCHEDULE_OPTIONS}
              />
            )}
          />
        </div>

        {/* Parameters — dynamic per type */}
        <div className="rounded-lg border bg-card p-4 space-y-4">
          <h3 className="text-sm font-semibold">
            Parameters for {selectedType.replace(/_/g, " ")}
          </h3>

          {/* Date range — for MOVEMENT, MAINTENANCE, AUDIT */}
          {["MOVEMENT", "MAINTENANCE", "AUDIT", "CUSTOM"].includes(selectedType) && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Start Date
                </label>
                <Controller
                  control={control}
                  name="paramStartDate"
                  render={({ field }) => (
                    <DatePicker
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                    />
                  )}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  End Date
                </label>
                <Controller
                  control={control}
                  name="paramEndDate"
                  render={({ field }) => (
                    <DatePicker
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                    />
                  )}
                />
              </div>
            </div>
          )}

          {/* Status filter — for ASSET_LIST */}
          {["ASSET_LIST", "CUSTOM"].includes(selectedType) && (
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Asset Status (leave blank for all)
              </label>
              <Controller
                control={control}
                name="paramStatus"
                render={({ field }) => (
                  <SelectField
                    value={field.value ?? ""}
                    onValueChange={field.onChange}
                    options={[
                      { value: "", label: "All Statuses" },
                      ...["ACTIVE", "IDLE", "IN_MAINTENANCE", "DISPOSED", "LOST", "BORROWED"].map(
                        (s) => ({ value: s, label: s.replace(/_/g, " ") }),
                      ),
                    ]}
                  />
                )}
              />
            </div>
          )}

          {/* Location (optional dropdown) */}
          {["ASSET_LIST", "MOVEMENT", "CUSTOM"].includes(selectedType) && (
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Location (optional — leave as &quot;All Locations&quot; for no filter)
              </label>
              <LocationTreePicker
                value={watch("paramLocationId") || null}
                onChange={(id) => setValue("paramLocationId", id ?? "")}
                placeholder="All Locations"
                clearLabel="All Locations"
                aria-label="Location"
              />
            </div>
          )}

          {/* Notes / custom query */}
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Notes / Additional filters
            </label>
            <Input
              type="text"
              {...register("paramNotes")}
              placeholder="Optional notes or extra context"
            />
          </div>
        </div>

        {/* Error */}
        {submitError && (
          <p className="text-sm text-destructive">{submitError}</p>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3">
          <Link
            href="/admin/reports"
            className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isSubmitting}
            data-tour="save-report-btn"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {isSubmitting ? "Creating..." : "Create Report"}
          </button>
        </div>
      </form>
    </div>
  );
}
