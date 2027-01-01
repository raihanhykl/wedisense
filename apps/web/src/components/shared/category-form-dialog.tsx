"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiPost, apiPut } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import CategoryTreePicker from "@/components/shared/category-tree-picker";
import { SelectField } from "@/components/ui/select-field";
import { Input, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type {
  AssetCategoryDetail,
  DepreciationMethod,
} from "@/types/admin";

// Form schema mirrors the backend Zod (apps/api/.../asset-categories/schema.ts)
// but stays in "string-in" shape so it lines up with what HTML form inputs
// emit. We coerce numeric strings → numbers via preprocess so input and
// output types match (z.infer doesn't diverge), which keeps the RHF
// Resolver typing happy.
const numericString = z.preprocess(
  (v) => {
    if (v === null || v === undefined || v === "") return undefined;
    return typeof v === "string" ? Number(v) : v;
  },
  z.number().optional(),
);

const categoryFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(255),
  code: z
    .string()
    .trim()
    .min(1, "Code is required")
    .max(32)
    .regex(
      /^[A-Z0-9_-]+$/,
      "Use uppercase letters, digits, underscores, or hyphens only (e.g. IT_EQUIP)",
    ),
  description: z.string().trim().max(2000),
  // Nullable so the dropdown's "no parent" option (value "") maps cleanly
  // to a SQL NULL on the backend.
  parentId: z.string().uuid().nullable(),
  depreciationMethod: z.enum(["STRAIGHT_LINE", "DECLINING_BALANCE", "NONE"]),
  defaultDepreciationRate: numericString.refine(
    (v) => v === undefined || (v >= 0 && v <= 100),
    { message: "Rate must be between 0 and 100" },
  ),
  defaultUsefulLifeMonths: numericString.refine(
    (v) => v === undefined || (Number.isInteger(v) && v > 0),
    { message: "Useful life must be a positive integer" },
  ),
  icon: z.string().trim().max(64),
  color: z
    .string()
    .trim()
    .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), {
      message: "Color must be a hex code like #1F2937",
    }),
});

type CategoryFormValues = z.infer<typeof categoryFormSchema>;

interface CategoryFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** Pass an existing category to switch the dialog into edit mode. */
  editing: AssetCategoryDetail | null;
  /** All known categories — used to populate the Parent tree picker. When
   *  editing, the current record and its whole subtree are hidden from the
   *  tree so a category can never become its own ancestor. */
  allCategories: AssetCategoryDetail[];
}

const DEPRECIATION_METHOD_OPTIONS: { value: DepreciationMethod; label: string }[] = [
  { value: "NONE", label: "None — no depreciation" },
  { value: "STRAIGHT_LINE", label: "Straight line — equal annual decrease" },
  { value: "DECLINING_BALANCE", label: "Declining balance — % of remaining value" },
];

const errorClass = "mt-1 text-xs text-destructive";
const labelClass = "mb-1 block text-sm font-medium";

export default function CategoryFormDialog({
  open,
  onClose,
  onSuccess,
  editing,
  allCategories,
}: CategoryFormDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    control,
    formState: { errors },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: {
      name: "",
      code: "",
      description: "",
      parentId: null,
      depreciationMethod: "NONE",
      defaultDepreciationRate: undefined,
      defaultUsefulLifeMonths: undefined,
      icon: "",
      color: "",
    },
  });

  // Re-populate the form whenever the dialog opens with a different record.
  // We always reset on open so a previous edit doesn't leak into a fresh add.
  useEffect(() => {
    if (!open) return;
    if (editing) {
      reset({
        name: editing.name,
        code: editing.code,
        description: editing.description ?? "",
        parentId: editing.parentId,
        depreciationMethod: editing.depreciationMethod,
        defaultDepreciationRate: editing.defaultDepreciationRate ?? undefined,
        defaultUsefulLifeMonths: editing.defaultUsefulLifeMonths ?? undefined,
        icon: editing.icon ?? "",
        color: editing.color ?? "",
      });
    } else {
      reset({
        name: "",
        code: "",
        description: "",
        parentId: null,
        depreciationMethod: "NONE",
        defaultDepreciationRate: undefined,
        defaultUsefulLifeMonths: undefined,
        icon: "",
        color: "",
      });
    }
    setSubmitError(null);
  }, [open, editing, reset]);

  // Selected method controls visibility of the rate/life inputs.
  const method = watch("depreciationMethod") as DepreciationMethod;
  const showDepreciationFields = method !== "NONE";

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload: Record<string, unknown> = {
        name: values.name,
        code: values.code,
        depreciationMethod: values.depreciationMethod,
      };
      if (values.description) payload['description'] = values.description;
      if (values.parentId) payload['parentId'] = values.parentId;
      else if (values.parentId === null) payload['parentId'] = null;
      if (values.defaultDepreciationRate !== undefined)
        payload['defaultDepreciationRate'] = values.defaultDepreciationRate;
      if (values.defaultUsefulLifeMonths !== undefined)
        payload['defaultUsefulLifeMonths'] = values.defaultUsefulLifeMonths;
      if (values.icon) payload['icon'] = values.icon;
      if (values.color) payload['color'] = values.color;

      if (editing) {
        await apiPut(`/api/asset-categories/${editing.id}`, payload);
      } else {
        await apiPost("/api/asset-categories", payload);
      }
      onSuccess();
      onClose();
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, "Save failed. Please try again."));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg space-y-4 p-6">
        <DialogTitle>
          {editing ? "Edit category" : "New category"}
        </DialogTitle>

        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3">
          <div>
            <label className={labelClass} htmlFor="cat-name">
              Name <span className="text-destructive">*</span>
            </label>
            <Input
              id="cat-name"
              {...register("name")}
              className={errors.name ? "border-destructive" : undefined}
            />
            {errors.name && (
              <p className={errorClass}>{errors.name.message}</p>
            )}
          </div>

          <div>
            <label className={labelClass} htmlFor="cat-code">
              Code <span className="text-destructive">*</span>
            </label>
            <Input
              id="cat-code"
              {...register("code")}
              placeholder="IT_EQUIP"
              className={errors.code ? "border-destructive font-mono" : "font-mono"}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Used in asset numbers; sub-categories are prefixed by their
              parent codes (WDS-{`{PARENT/CODE}`}-2026-00001, e.g.{" "}
              <span className="font-mono">WDS-IT/NB-2026-00001</span>). Cannot
              be changed after assets are assigned.
            </p>
            {errors.code && (
              <p className={errorClass}>{errors.code.message}</p>
            )}
          </div>

          <div>
            <label className={labelClass} htmlFor="cat-parent">
              Parent category
            </label>
            <CategoryTreePicker
              id="cat-parent"
              data-tour="category-tree-picker"
              value={watch("parentId")}
              onChange={(parentId) =>
                setValue("parentId", parentId, { shouldValidate: true, shouldDirty: true })
              }
              categories={allCategories}
              excludeId={editing?.id ?? null}
              placeholder="— No parent (root) —"
              clearLabel="— No parent (root) —"
            />
          </div>

          <div>
            <label className={labelClass} htmlFor="cat-desc">
              Description
            </label>
            <Textarea
              id="cat-desc"
              {...register("description")}
              rows={2}
            />
          </div>

          <div>
            <label className={labelClass} htmlFor="cat-depr">
              Depreciation method
            </label>
            <Controller
              name="depreciationMethod"
              control={control}
              render={({ field }) => (
                <SelectField
                  id="cat-depr"
                  value={field.value}
                  onValueChange={field.onChange}
                  options={DEPRECIATION_METHOD_OPTIONS}
                />
              )}
            />
          </div>

          {showDepreciationFields && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass} htmlFor="cat-rate">
                  Default rate (% / year)
                </label>
                <Input
                  id="cat-rate"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  {...register("defaultDepreciationRate")}
                  className={errors.defaultDepreciationRate ? "border-destructive" : undefined}
                />
                {errors.defaultDepreciationRate && (
                  <p className={errorClass}>
                    {errors.defaultDepreciationRate.message}
                  </p>
                )}
              </div>
              <div>
                <label className={labelClass} htmlFor="cat-life">
                  Useful life (months)
                </label>
                <Input
                  id="cat-life"
                  type="number"
                  step="1"
                  min="1"
                  {...register("defaultUsefulLifeMonths")}
                  className={errors.defaultUsefulLifeMonths ? "border-destructive" : undefined}
                />
                {errors.defaultUsefulLifeMonths && (
                  <p className={errorClass}>
                    {errors.defaultUsefulLifeMonths.message}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="cat-icon">
                Icon (optional)
              </label>
              <Input
                id="cat-icon"
                {...register("icon")}
                placeholder="laptop"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="cat-color">
                Color (optional)
              </label>
              <Input
                id="cat-color"
                {...register("color")}
                placeholder="#1F2937"
                className={errors.color ? "border-destructive font-mono" : "font-mono"}
              />
              {errors.color && (
                <p className={errorClass}>{errors.color.message}</p>
              )}
            </div>
          </div>

          {submitError && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-sm text-destructive">
              {submitError}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2">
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
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Saving..." : editing ? "Save changes" : "Create category"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
