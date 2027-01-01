"use client";

import { useEffect, useState } from "react";
import { useForm, Controller, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiPost, apiPut } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import { cn } from "@/lib/utils";
import type { LabelTemplateItem } from "@/types/admin";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { Checkbox } from "@/components/ui/checkbox";

// ── Constants ──────────────────────────────────────────────────────
const FIELD_TYPES = [
  "barcode",
  "qr_code",
  "text",
  "field",
  "divider",
] as const;

const FIELD_KEY_OPTIONS = [
  "asset_number",
  "serial_number",
  "name",
  "location",
  "assigned_to",
  "purchase_date",
  "warranty_end_date",
] as const;

const FIELD_TYPE_OPTIONS = FIELD_TYPES.map((ft) => ({
  value: ft,
  label: ft.replace(/_/g, " "),
}));

const FIELD_KEY_SELECT_OPTIONS = FIELD_KEY_OPTIONS.map((fk) => ({
  value: fk,
  label: fk.replace(/_/g, " "),
}));

// ── Zod schema ─────────────────────────────────────────────────────
const optionalNumber = z.preprocess(
  (val) => (val === "" || val === undefined || val === null ? undefined : Number(val)),
  z.number().optional(),
);

const labelFieldSchema = z.object({
  type: z.enum(FIELD_TYPES),
  field_key: z.string().optional(),
  label: z.string().optional(),
  x: z.coerce.number().min(0, "x must be >= 0"),
  y: z.coerce.number().min(0, "y must be >= 0"),
  width: optionalNumber,
  font_size: optionalNumber,
  bold: z.boolean().optional(),
  custom_value: z.string().optional(),
});

const templateSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  paperWidthMm: z.coerce.number().min(1, "Width must be > 0"),
  paperHeightMm: z.coerce.number().min(1, "Height must be > 0"),
  isDefault: z.boolean(),
  fields: z.array(labelFieldSchema),
});

type TemplateFormValues = z.infer<typeof templateSchema>;

// ── Props ──────────────────────────────────────────────────────────
interface LabelTemplateDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  template?: LabelTemplateItem | null;
}

// ── Component ──────────────────────────────────────────────────────
export default function LabelTemplateDialog({
  open,
  onClose,
  onSaved,
  template,
}: LabelTemplateDialogProps) {
  const isEdit = !!template;
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors },
  } = useForm<TemplateFormValues>({
    resolver: zodResolver(templateSchema),
    defaultValues: {
      name: "",
      description: "",
      paperWidthMm: 50,
      paperHeightMm: 25,
      isDefault: false,
      fields: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "fields",
  });

  useEffect(() => {
    if (open) {
      if (template) {
        reset({
          name: template.name,
          description: template.description ?? "",
          paperWidthMm: template.paperWidthMm,
          paperHeightMm: template.paperHeightMm,
          isDefault: template.isDefault,
          fields: template.fields.map((f) => ({
            type: f.type,
            field_key: f.field_key ?? "",
            label: f.label ?? "",
            x: f.x,
            y: f.y,
            width: f.width,
            font_size: f.font_size,
            bold: f.bold ?? false,
            custom_value: f.custom_value ?? "",
          })),
        });
      } else {
        reset({
          name: "",
          description: "",
          paperWidthMm: 50,
          paperHeightMm: 25,
          isDefault: false,
          fields: [],
        });
      }
    }
  }, [open, template, reset]);

  const onSubmit = async (data: TemplateFormValues) => {
    setSubmitting(true);
    setSubmitError("");
    try {
      const payload = {
        ...data,
        description: data.description || undefined,
        fields: data.fields.map((f) => ({
          ...f,
          field_key: f.field_key || undefined,
          label: f.label || undefined,
          width: f.width || undefined,
          font_size: f.font_size || undefined,
          custom_value: f.custom_value || undefined,
        })),
      };
      if (isEdit) {
        await apiPut(`/api/label-templates/${template.id}`, payload);
      } else {
        await apiPost("/api/label-templates", payload);
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setSubmitError(getApiErrorMessage(err,
        isEdit
          ? "Failed to update template. Please try again."
          : "Failed to create template. Please try again.",
      ));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddField = () => {
    append({
      type: "text",
      field_key: "",
      label: "",
      x: 0,
      y: 0,
      width: undefined,
      font_size: undefined,
      bold: false,
      custom_value: "",
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl space-y-4 p-6">
        <DialogTitle>
          {isEdit ? "Edit Template" : "New Label Template"}
        </DialogTitle>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Name */}
          <div>
            <label className="mb-1 block text-sm font-medium">Name</label>
            <Input
              type="text"
              {...register("name")}
              placeholder="e.g. Standard Asset Label"
            />
            {errors.name?.message && (
              <p className="mt-1 text-xs text-destructive">
                {errors.name.message}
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

          {/* Paper size */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Paper Width (mm)
              </label>
              <Input
                type="number"
                {...register("paperWidthMm")}
              />
              {errors.paperWidthMm?.message && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.paperWidthMm.message}
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                Paper Height (mm)
              </label>
              <Input
                type="number"
                {...register("paperHeightMm")}
              />
              {errors.paperHeightMm?.message && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.paperHeightMm.message}
                </p>
              )}
            </div>
          </div>

          {/* Is Default */}
          <div className="flex items-center gap-2">
            <Controller
              control={control}
              name="isDefault"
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
            <label className="text-sm font-medium">Set as Default</label>
          </div>

          {/* ── Field Editor ──────────────────────────────────────── */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-sm font-medium">Fields</label>
              <button
                type="button"
                onClick={handleAddField}
                className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                Add Field
              </button>
            </div>

            {fields.length === 0 && (
              <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                No fields yet. Click &quot;Add Field&quot; to start building
                your label layout.
              </p>
            )}

            <div className="space-y-3">
              {fields.map((field, index) => {
                const fieldType = watch(`fields.${index}.type`);
                return (
                  <div
                    key={field.id}
                    className="rounded-md border bg-muted/30 p-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">
                        Field {index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="rounded px-2 py-0.5 text-xs text-red-700 hover:bg-red-100"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {/* Type */}
                      <div>
                        <label className="mb-1 block text-xs text-muted-foreground">
                          Type
                        </label>
                        <Controller
                          control={control}
                          name={`fields.${index}.type`}
                          render={({ field: f }) => (
                            <SelectField
                              value={f.value}
                              onValueChange={f.onChange}
                              options={FIELD_TYPE_OPTIONS}
                              className="text-sm"
                            />
                          )}
                        />
                      </div>

                      {/* Field Key (only for 'field' type) */}
                      {fieldType === "field" && (
                        <div>
                          <label className="mb-1 block text-xs text-muted-foreground">
                            Field Key
                          </label>
                          <Controller
                            control={control}
                            name={`fields.${index}.field_key`}
                            render={({ field: f }) => (
                              <SelectField
                                value={f.value ?? ""}
                                onValueChange={f.onChange}
                                options={FIELD_KEY_SELECT_OPTIONS}
                                placeholder="Select field..."
                                className="text-sm"
                              />
                            )}
                          />
                        </div>
                      )}

                      {/* Label */}
                      <div>
                        <label className="mb-1 block text-xs text-muted-foreground">
                          Label
                        </label>
                        <Input
                          type="text"
                          {...register(`fields.${index}.label`)}
                          placeholder="Optional label"
                          className="text-sm"
                        />
                      </div>

                      {/* X */}
                      <div>
                        <label className="mb-1 block text-xs text-muted-foreground">
                          X
                        </label>
                        <Input
                          type="number"
                          {...register(`fields.${index}.x`)}
                          className="text-sm"
                        />
                        {errors.fields?.[index]?.x?.message && (
                          <p className="mt-0.5 text-xs text-destructive">
                            {errors.fields[index]?.x?.message}
                          </p>
                        )}
                      </div>

                      {/* Y */}
                      <div>
                        <label className="mb-1 block text-xs text-muted-foreground">
                          Y
                        </label>
                        <Input
                          type="number"
                          {...register(`fields.${index}.y`)}
                          className="text-sm"
                        />
                        {errors.fields?.[index]?.y?.message && (
                          <p className="mt-0.5 text-xs text-destructive">
                            {errors.fields[index]?.y?.message}
                          </p>
                        )}
                      </div>

                      {/* Width */}
                      <div>
                        <label className="mb-1 block text-xs text-muted-foreground">
                          Width
                        </label>
                        <Input
                          type="number"
                          {...register(`fields.${index}.width`)}
                          placeholder="Auto"
                          className="text-sm"
                        />
                      </div>

                      {/* Font Size */}
                      <div>
                        <label className="mb-1 block text-xs text-muted-foreground">
                          Font Size
                        </label>
                        <Input
                          type="number"
                          {...register(`fields.${index}.font_size`)}
                          placeholder="Default"
                          className="text-sm"
                        />
                      </div>

                      {/* Bold */}
                      <div className="flex items-end pb-1">
                        <label className="flex items-center gap-2 text-sm">
                          <Controller
                            control={control}
                            name={`fields.${index}.bold`}
                            render={({ field: f }) => (
                              <Checkbox
                                checked={f.value ?? false}
                                onCheckedChange={(checked) =>
                                  f.onChange(checked === true)
                                }
                              />
                            )}
                          />
                          Bold
                        </label>
                      </div>

                      {/* Custom Value (for 'text' type) */}
                      {fieldType === "text" && (
                        <div className="col-span-2 sm:col-span-3">
                          <label className="mb-1 block text-xs text-muted-foreground">
                            Custom Value
                          </label>
                          <Input
                            type="text"
                            {...register(`fields.${index}.custom_value`)}
                            placeholder="Static text to display"
                            className="text-sm"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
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
                  : "Create Template"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
