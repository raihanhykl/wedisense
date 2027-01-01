"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { getApiErrorMessage } from "@/lib/error";
import AssetLocationFields from "@/components/shared/asset-location-fields";
import ProductPicker from "@/components/shared/product-picker";
import UserPicker from "@/components/shared/user-picker";
import { SelectField } from "@/components/ui/select-field";
import { DatePicker } from "@/components/ui/date-picker";
import { Input, Textarea } from "@/components/ui/input";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import type { AssetFormData } from "@/types/admin";

// ── Zod schema ──────────────────────────────────────────────────────
const assetSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  name: z.string().min(1, "Name is required"),
  serialNumber: z.string().optional().default(""),
  locationId: z.string().min(1, "Location is required"),
  assignedToUserId: z.string().optional().default(""),
  status: z.string().min(1, "Status is required"),
  condition: z.string().min(1, "Condition is required"),
  purchaseDate: z.string().optional().default(""),
  purchasePrice: z.string().optional().default(""),
  vendor: z.string().optional().default(""),
  invoiceNumber: z.string().optional().default(""),
  warrantyStartDate: z.string().optional().default(""),
  warrantyEndDate: z.string().optional().default(""),
  usefulLifeMonths: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

type AssetSchemaValues = z.infer<typeof assetSchema>;

// ── Status & condition options ──────────────────────────────────────
const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "ACTIVE" },
  { value: "IDLE", label: "IDLE" },
  { value: "IN_MAINTENANCE", label: "IN MAINTENANCE" },
  { value: "DISPOSED", label: "DISPOSED" },
  { value: "LOST", label: "LOST" },
  { value: "BORROWED", label: "BORROWED" },
];

const CONDITION_OPTIONS = [
  { value: "NEW", label: "NEW" },
  { value: "GOOD", label: "GOOD" },
  { value: "FAIR", label: "FAIR" },
  { value: "POOR", label: "POOR" },
  { value: "DAMAGED", label: "DAMAGED" },
];

// ── Props ───────────────────────────────────────────────────────────
interface AssetFormProps {
  defaultValues?: AssetFormData;
  /** Pre-fills the ProductPicker chip when editing an existing asset.
   *  The form data only carries productId — the label comes through
   *  this side-channel so we don't need an extra fetch on mount. */
  defaultProductLabel?: string | null;
  /** When editing an existing asset, the saved assignee may be resigned.
   *  Pass them here so UserPicker can display their name even though they
   *  won't appear in the active-users list. */
  currentAssignee?: { id: string; name: string } | null;
  /** Why the holder and location cannot be changed right now. */
  moveLock?: React.ReactNode;
  onSubmit: (data: AssetFormData) => Promise<void>;
  submitLabel: string;
}

const labelClass = "mb-1 block text-sm font-medium";
const errorClass = "mt-1 text-xs text-destructive";

// ── Component ───────────────────────────────────────────────────────
export default function AssetForm({
  defaultValues,
  defaultProductLabel,
  currentAssignee,
  moveLock,
  onSubmit,
  submitLabel,
}: AssetFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [productLabel, setProductLabel] = useState(defaultProductLabel ?? "");

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    control,
    formState: { errors, isDirty },
  } = useForm<AssetSchemaValues>({
    resolver: zodResolver(assetSchema),
    defaultValues: defaultValues ?? {
      productId: "",
      name: "",
      serialNumber: "",
      locationId: "",
      assignedToUserId: "",
      status: "ACTIVE",
      condition: "NEW",
      purchaseDate: "",
      purchasePrice: "",
      vendor: "",
      invoiceNumber: "",
      warrantyStartDate: "",
      warrantyEndDate: "",
      usefulLifeMonths: "",
      notes: "",
    },
  });

  void watch;

  const onFormSubmit = async (data: AssetSchemaValues) => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(data as AssetFormData);
      reset(data);
    } catch (err: unknown) {
      setSubmitError(getApiErrorMessage(err, "Failed to save asset. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  // ── Unsaved-changes guard ──────────────────────────────────────────
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const handleCancel = async () => {
    if (isDirty) {
      const ok = await confirmDialog({
        title: "Discard changes?",
        description: "You have unsaved changes. Are you sure you want to discard them?",
        confirmLabel: "Discard",
        destructive: true,
      });
      if (!ok) return;
    }
    window.history.back();
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(onFormSubmit)(e)}
      className="space-y-8"
    >
      {/* Product & Basic */}
      <fieldset className="min-w-0 rounded-lg border bg-card p-5">
        <legend className="px-2 text-lg font-semibold">Basic Info</legend>
        {moveLock && (
          <div
            role="status"
            className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            {moveLock}
          </div>
        )}
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          {/* Product picker */}
          <div>
            <label className={labelClass}>Product</label>
            <Controller
              name="productId"
              control={control}
              render={({ field }) => (
                <ProductPicker
                  value={
                    field.value
                      ? { id: field.value, label: productLabel }
                      : null
                  }
                  onChange={(next) => {
                    field.onChange(next?.id ?? "");
                    setProductLabel(next?.label ?? "");
                    if (next && !defaultValues) {
                      setValue("name", next.label);
                    }
                  }}
                  invalid={!!errors.productId}
                />
              )}
            />
            {errors.productId && (
              <p className={errorClass}>{errors.productId.message}</p>
            )}
          </div>

          {/* Name */}
          <div>
            <label htmlFor="name" className={labelClass}>
              Name
            </label>
            <Input id="name" {...register("name")} />
            {errors.name && (
              <p className={errorClass}>{errors.name.message}</p>
            )}
          </div>

          {/* Serial Number */}
          <div>
            <label htmlFor="serialNumber" className={labelClass}>
              Serial Number
            </label>
            <Input id="serialNumber" {...register("serialNumber")} />
          </div>

          {/* Location and sub-area */}
          <Controller
            name="locationId"
            control={control}
            render={({ field }) => (
              <AssetLocationFields
                value={field.value}
                onChange={field.onChange}
                error={errors.locationId?.message}
                disabled={Boolean(moveLock)}
              />
            )}
          />

          {/* Assigned To */}
          <div>
            <label htmlFor="assignedToUserId" className={labelClass}>
              Assigned To
            </label>
            <Controller
              name="assignedToUserId"
              control={control}
              render={({ field }) => (
                <UserPicker
                  id="assignedToUserId"
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                  noneLabel="-- Unassigned --"
                  disabled={Boolean(moveLock)}
                  current={currentAssignee}
                />
              )}
            />
          </div>

          {/* Status */}
          <div>
            <label htmlFor="status" className={labelClass}>
              Status
            </label>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <SelectField
                  id="status"
                  value={field.value}
                  onValueChange={field.onChange}
                  options={STATUS_OPTIONS}
                  invalid={!!errors.status}
                />
              )}
            />
            {errors.status && (
              <p className={errorClass}>{errors.status.message}</p>
            )}
          </div>

          {/* Condition */}
          <div>
            <label htmlFor="condition" className={labelClass}>
              Condition
            </label>
            <Controller
              name="condition"
              control={control}
              render={({ field }) => (
                <SelectField
                  id="condition"
                  value={field.value}
                  onValueChange={field.onChange}
                  options={CONDITION_OPTIONS}
                  invalid={!!errors.condition}
                />
              )}
            />
            {errors.condition && (
              <p className={errorClass}>{errors.condition.message}</p>
            )}
          </div>
        </div>
      </fieldset>

      {/* Financial */}
      <fieldset className="min-w-0 rounded-lg border bg-card p-5">
        <legend className="px-2 text-lg font-semibold">Financial</legend>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          <div>
            <label htmlFor="purchaseDate" className={labelClass}>
              Purchase Date
            </label>
            <Controller
              name="purchaseDate"
              control={control}
              render={({ field }) => (
                <DatePicker
                  id="purchaseDate"
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                />
              )}
            />
          </div>
          <div>
            <label htmlFor="purchasePrice" className={labelClass}>
              Purchase Price (IDR)
            </label>
            <Input
              id="purchasePrice"
              type="number"
              step="1"
              {...register("purchasePrice")}
            />
          </div>
          <div>
            <label htmlFor="vendor" className={labelClass}>
              Vendor
            </label>
            <Input id="vendor" {...register("vendor")} />
          </div>
          <div>
            <label htmlFor="invoiceNumber" className={labelClass}>
              Invoice Number
            </label>
            <Input id="invoiceNumber" {...register("invoiceNumber")} />
          </div>
          <div>
            <label htmlFor="usefulLifeMonths" className={labelClass}>
              Useful Life (months)
            </label>
            <Input
              id="usefulLifeMonths"
              type="number"
              {...register("usefulLifeMonths")}
            />
          </div>
        </div>
      </fieldset>

      {/* Warranty */}
      <fieldset className="min-w-0 rounded-lg border bg-card p-5">
        <legend className="px-2 text-lg font-semibold">Warranty</legend>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          <div>
            <label htmlFor="warrantyStartDate" className={labelClass}>
              Warranty Start Date
            </label>
            <Controller
              name="warrantyStartDate"
              control={control}
              render={({ field }) => (
                <DatePicker
                  id="warrantyStartDate"
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                />
              )}
            />
          </div>
          <div>
            <label htmlFor="warrantyEndDate" className={labelClass}>
              Warranty End Date
            </label>
            <Controller
              name="warrantyEndDate"
              control={control}
              render={({ field }) => (
                <DatePicker
                  id="warrantyEndDate"
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                />
              )}
            />
          </div>
        </div>
      </fieldset>

      {/* Notes */}
      <fieldset className="min-w-0 rounded-lg border bg-card p-5">
        <legend className="px-2 text-lg font-semibold">Notes</legend>
        <div className="mt-4">
          <Textarea
            id="notes"
            rows={4}
            {...register("notes")}
            placeholder="Additional notes..."
          />
        </div>
      </fieldset>

      {submitError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {submitError}
        </div>
      )}

      {/* Submit */}
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={() => void handleCancel()}
          className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-primary px-6 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {submitting ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
