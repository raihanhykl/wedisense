"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import AssetLocationFields from "@/components/shared/asset-location-fields";
import { apiGetPaginated, apiPost } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import { HANDOVER_STATUS_LABELS, HANDOVER_TYPE_LABELS } from "@/lib/handover";
import type { HandoverFormListItem } from "@/types/admin";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { SearchPicker } from "@/components/ui/search-picker";
import AssetPicker from "@/components/shared/asset-picker";
import UserPicker from "@/components/shared/user-picker";
import { DatePicker } from "@/components/ui/date-picker";

// ── Movement types ──────────────────────────────────────────────────
const MOVEMENT_TYPES = [
  "ASSIGNMENT",
  "UNASSIGNMENT",
  "LOCATION_TRANSFER",
  "LOAN_OUT",
  "LOAN_RETURN",
  "SWAP",
  "SEND_TO_MAINTENANCE",
  "RETURN_FROM_MAINTENANCE",
  "DISPOSAL",
  "LOST",
  "FOUND",
  "RESIGNATION_RETURN",
] as const;

type MovementType = (typeof MOVEMENT_TYPES)[number];

const MOVEMENT_TYPE_OPTIONS = MOVEMENT_TYPES.map((type) => ({
  value: type,
  label: type.replace(/_/g, " "),
}));

// ── Dynamic Zod schema ──────────────────────────────────────────────
function buildSchema(movementType: MovementType) {
  const base = {
    movementType: z.enum(MOVEMENT_TYPES),
    notes: z.string().optional(),
    // Optional on every type: maintenance, disposal and found/lost movements
    // have no signed handover document behind them.
    handoverFormId: z.string().optional(),
  };

  switch (movementType) {
    case "ASSIGNMENT":
      return z.object({
        ...base,
        assetId: z.string().min(1, "Asset is required"),
        toUserId: z.string().min(1, "User is required"),
      });
    case "UNASSIGNMENT":
    case "LOAN_RETURN":
    case "SEND_TO_MAINTENANCE":
    case "RETURN_FROM_MAINTENANCE":
    case "LOST":
    case "FOUND":
      return z.object({
        ...base,
        assetId: z.string().min(1, "Asset is required"),
      });
    case "LOCATION_TRANSFER":
      return z.object({
        ...base,
        assetId: z.string().min(1, "Asset is required"),
        toLocationId: z.string().min(1, "Location is required"),
      });
    case "LOAN_OUT":
      return z.object({
        ...base,
        assetId: z.string().min(1, "Asset is required"),
        toUserId: z.string().min(1, "User is required"),
        expectedReturnDate: z.string().min(1, "Expected return date is required"),
      });
    case "SWAP":
      return z.object({
        ...base,
        assetId: z.string().min(1, "Asset is required"),
        swapWithAssetId: z.string().min(1, "Swap asset is required"),
      });
    case "DISPOSAL":
      return z.object({
        ...base,
        assetId: z.string().min(1, "Asset is required"),
        notes: z.string().min(1, "Reason is required for disposal"),
      });
    case "RESIGNATION_RETURN":
      return z.object({
        ...base,
        userId: z.string().min(1, "User is required"),
      });
  }
}

// ── Form values type ────────────────────────────────────────────────
interface MovementFormValues {
  movementType: MovementType;
  notes?: string;
  assetId?: string;
  toUserId?: string;
  toLocationId?: string;
  expectedReturnDate?: string;
  swapWithAssetId?: string;
  userId?: string;
  handoverFormId?: string;
}

// Every field starts as "" so an untouched one reports its own message
// ("Asset is required") instead of a bare "Required". Fields the chosen type
// does not use are dropped by its schema before the request is sent.
const EMPTY_FIELDS: Omit<MovementFormValues, "movementType"> = {
  notes: "",
  assetId: "",
  toUserId: "",
  toLocationId: "",
  expectedReturnDate: "",
  swapWithAssetId: "",
  userId: "",
  handoverFormId: "",
};

// ── Props ───────────────────────────────────────────────────────────
interface MovementFormDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

// ── Component ───────────────────────────────────────────────────────
export default function MovementFormDialog({
  open,
  onClose,
  onCreated,
}: MovementFormDialogProps) {
  const [handoverForm, setHandoverForm] = useState<HandoverFormListItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const [selectedType, setSelectedType] = useState<MovementType>("ASSIGNMENT");

  const schema = useMemo(() => buildSchema(selectedType), [selectedType]);

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors },
  } = useForm<MovementFormValues>({
    resolver: zodResolver(schema as z.ZodType<MovementFormValues>),
    defaultValues: { ...EMPTY_FIELDS, movementType: "ASSIGNMENT" },
  });

  // Start clean every time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setSelectedType("ASSIGNMENT");
    setHandoverForm(null);
    setSubmitError("");
    reset({ ...EMPTY_FIELDS, movementType: "ASSIGNMENT" });
  }, [open, reset]);

  const assetId = watch("assetId");
  const swapWithAssetId = watch("swapWithAssetId");

  const handleTypeChange = (type: MovementType) => {
    setSelectedType(type);
    setHandoverForm(null);
    setSubmitError("");
    reset({ ...EMPTY_FIELDS, movementType: type });
  };

  const onSubmit = async (data: MovementFormValues) => {
    setSubmitting(true);
    setSubmitError("");
    try {
      await apiPost("/api/movements", {
        ...data,
        // "" fails the server's uuid check; null reads as deliberately unset.
        handoverFormId: data.handoverFormId ? data.handoverFormId : null,
      });
      onCreated();
      onClose();
    } catch (err: unknown) {
      setSubmitError(getApiErrorMessage(err, "Failed to create movement. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  // Fields that need asset
  const needsAsset = selectedType !== "RESIGNATION_RETURN";
  // Fields that need toUser
  const needsToUser =
    selectedType === "ASSIGNMENT" || selectedType === "LOAN_OUT";
  // Fields that need toLocation
  const needsToLocation = selectedType === "LOCATION_TRANSFER";
  // Fields that need expectedReturnDate
  const needsReturnDate = selectedType === "LOAN_OUT";
  // Fields that need swapWithAssetId
  const needsSwapAsset = selectedType === "SWAP";
  // Fields that need userId (no asset)
  const needsUserId = selectedType === "RESIGNATION_RETURN";
  // Disposal needs required notes
  const notesRequired = selectedType === "DISPOSAL";

  // Only movements that involve a person taking or giving up custody have a
  // handover document behind them. Maintenance, disposal and found/lost are
  // internal state changes nobody signs for.
  const supportsHandoverForm = (
    [
      "ASSIGNMENT",
      "UNASSIGNMENT",
      "LOCATION_TRANSFER",
      "LOAN_OUT",
      "LOAN_RETURN",
      "SWAP",
      "RESIGNATION_RETURN",
    ] as MovementType[]
  ).includes(selectedType);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg space-y-4 p-6">
        <DialogTitle>New Movement</DialogTitle>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Movement Type */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Movement Type
            </label>
            <SelectField
              value={selectedType}
              onValueChange={(val) => handleTypeChange(val as MovementType)}
              options={MOVEMENT_TYPE_OPTIONS}
              data-tour="movement-type-select"
            />
          </div>

          {/* Asset (searchable) */}
          {needsAsset && (
            <div>
              <label className="mb-1 block text-sm font-medium">
                Asset <span className="text-destructive">*</span>
              </label>
              <Controller
                control={control}
                name="assetId"
                render={({ field }) => (
                  <AssetPicker
                    value={field.value ?? ""}
                    onValueChange={field.onChange}
                    invalid={!!errors.assetId}
                    excludeIds={swapWithAssetId ? [swapWithAssetId] : []}
                  />
                )}
              />
              {errors.assetId?.message && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.assetId.message}
                </p>
              )}
            </div>
          )}

          {/* Swap Asset (searchable) */}
          {needsSwapAsset && (
            <div>
              <label className="mb-1 block text-sm font-medium">
                Swap With Asset <span className="text-destructive">*</span>
              </label>
              <Controller
                control={control}
                name="swapWithAssetId"
                render={({ field }) => (
                  <AssetPicker
                    value={field.value ?? ""}
                    onValueChange={field.onChange}
                    invalid={!!errors.swapWithAssetId}
                    excludeIds={assetId ? [assetId] : []}
                    aria-label="Swap with asset"
                  />
                )}
              />
              {errors.swapWithAssetId?.message && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.swapWithAssetId.message}
                </p>
              )}
            </div>
          )}

          {/* To User */}
          {needsToUser && (
            <div>
              <label className="mb-1 block text-sm font-medium">
                To User <span className="text-destructive">*</span>
              </label>
              <Controller
                control={control}
                name="toUserId"
                render={({ field }) => (
                  <UserPicker
                    value={field.value ?? ""}
                    onValueChange={field.onChange}
                    invalid={!!errors.toUserId}
                  />
                )}
              />
              {errors.toUserId?.message && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.toUserId.message}
                </p>
              )}
            </div>
          )}

          {/* User (for resignation return) */}
          {needsUserId && (
            <div>
              <label className="mb-1 block text-sm font-medium">
                User <span className="text-destructive">*</span>
              </label>
              <Controller
                control={control}
                name="userId"
                render={({ field }) => (
                  <UserPicker
                    value={field.value ?? ""}
                    onValueChange={field.onChange}
                    invalid={!!errors.userId}
                  />
                )}
              />
              {errors.userId?.message && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.userId.message}
                </p>
              )}
            </div>
          )}

          {/* To Location */}
          {needsToLocation && (
            <Controller
              control={control}
              name="toLocationId"
              render={({ field }) => (
                <AssetLocationFields
                  label="To Location"
                  value={field.value ?? ""}
                  onChange={field.onChange}
                  error={errors.toLocationId?.message}
                />
              )}
            />
          )}

          {/* Expected Return Date */}
          {needsReturnDate && (
            <div>
              <label className="mb-1 block text-sm font-medium">
                Expected Return Date
              </label>
              <Controller
                control={control}
                name="expectedReturnDate"
                render={({ field }) => (
                  <DatePicker
                    value={field.value ?? ""}
                    onValueChange={field.onChange}
                    invalid={!!errors.expectedReturnDate}
                  />
                )}
              />
              {errors.expectedReturnDate?.message && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.expectedReturnDate.message}
                </p>
              )}
            </div>
          )}

          {/* Handover form (BAST) — the signed paper trail behind this move */}
          {supportsHandoverForm && (
            <div data-tour="movement-handover-form">
              <label className="mb-1 block text-sm font-medium">
                Handover form (optional)
              </label>
              <Controller
                control={control}
                name="handoverFormId"
                render={({ field }) => (
                  // Only issued and signed forms can back a movement: a draft
                  // has never been printed and a cancelled one is void.
                  <SearchPicker<HandoverFormListItem>
                    valueText={handoverForm?.formNumber ?? null}
                    placeholder="No handover form"
                    searchPlaceholder="Form number, employee or asset number"
                    ariaLabel="Handover form"
                    queryKey={["movement-handover-forms"]}
                    fetchItems={async (search) => {
                      const res = await apiGetPaginated<HandoverFormListItem[]>(
                        "/api/handover-forms",
                        { status: "ISSUED,SIGNED", search: search || undefined, limit: 20 },
                      );
                      return res.data;
                    }}
                    renderItem={(form) => (
                      <>
                        <span className="font-medium">{form.formNumber}</span>
                        <span className="text-xs text-muted-foreground">
                          {[form.fromUser?.name, form.toUser?.name].filter(Boolean).join(" → ")}
                          {` · ${HANDOVER_TYPE_LABELS[form.handoverType]} · ${form._count.items} asset(s) · ${HANDOVER_STATUS_LABELS[form.status]}`}
                        </span>
                      </>
                    )}
                    onSelect={(form) => {
                      setHandoverForm(form);
                      field.onChange(form?.id ?? "");
                    }}
                  />
                )}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Only issued or signed forms are listed. The asset you are moving
                must be on the form, or the submission is rejected.
                {handoverForm && !handoverForm.scanFileName && (
                  <span className="mt-1 block text-amber-700">
                    This form has no signed scan yet — upload it on the form&apos;s
                    page so the movement has its evidence attached.
                  </span>
                )}
              </p>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="mb-1 block text-sm font-medium">
              Notes{notesRequired && " (required)"}
            </label>
            <Textarea
              {...register("notes")}
              rows={3}
              placeholder={
                notesRequired
                  ? "Provide reason for disposal..."
                  : "Optional notes..."
              }
            />
            {errors.notes?.message && (
              <p className="mt-1 text-xs text-destructive">
                {errors.notes.message}
              </p>
            )}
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
              {submitting ? "Creating..." : "Create Movement"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
