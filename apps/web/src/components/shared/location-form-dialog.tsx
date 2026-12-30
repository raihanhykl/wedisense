"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import LocationTreePicker from "@/components/shared/location-tree-picker";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectField } from "@/components/ui/select-field";
import { referenceQueryKeys } from "@/hooks/use-reference-data";
import { getApiErrorMessage } from "@/lib/error";
import { apiPost, apiPut, apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  LOCATION_LEVEL_OPTIONS,
  LOCATION_TYPE_OPTIONS,
  type LocationLevel,
  type LocationTypeValue,
} from "@/lib/location-types";
import type { LocationFlat } from "@/types/admin";

interface CityOption {
  code: string;
  name: string;
  province: { name: string };
}

interface DistrictOption {
  code: string;
  name: string;
}

// Mirror of the backend Zod enum (apps/api/src/modules/locations/schema.ts).
// Keeping this in lock-step prevents the silent-400 class of bugs where the
// form sends a string the API doesn't accept.
const LOCATION_TYPE_VALUES = LOCATION_TYPE_OPTIONS.map((o) => o.value) as [
  LocationTypeValue,
  ...LocationTypeValue[],
];

// Number fields arrive as empty strings from blank inputs. Convert to
// null before validation so Zod's number/range checks don't run on "".
const optionalNumber = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z.number().nullable(),
);

const locationSchema = z.object({
  name: z.string().min(1, "Name is required"),
  code: z.string().min(1, "Code is required"),
  address: z.string().optional().default(""),
  level: z.enum(["REGION", "SITE", "AREA"]),
  // Only narrows the district list; the server takes the city from the district.
  cityCode: z.string().default(""),
  districtCode: z.string().default(""),
  holdsStock: z.boolean().default(false),
  type: z.enum(LOCATION_TYPE_VALUES, {
    errorMap: () => ({ message: "Type is required" }),
  }),
  parentId: z.string().nullable().default(null),
  isActive: z.boolean().default(true),
  // Tier 4 metadata fields. All nullable — blank input = null.
  latitude: optionalNumber.refine(
    (n) => n === null || (n >= -90 && n <= 90),
    "Latitude must be between -90 and 90",
  ),
  longitude: optionalNumber.refine(
    (n) => n === null || (n >= -180 && n <= 180),
    "Longitude must be between -180 and 180",
  ),
  photoUrl: z
    .string()
    .url("Must be a valid URL")
    .or(z.literal(""))
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null),
  contactPhone: z
    .string()
    .max(50)
    .or(z.literal(""))
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null),
  contactEmail: z
    .string()
    .email("Must be a valid email")
    .or(z.literal(""))
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null),
}).superRefine((data, ctx) => {
  const require = (field: "cityCode" | "districtCode" | "parentId", message: string) => {
    if (!data[field]) ctx.addIssue({ code: "custom", path: [field], message });
  };
  if (data.level === "SITE") {
    require("cityCode", "City is required");
    require("districtCode", "District is required");
  }
  if (data.level === "AREA") require("parentId", "Choose the site this sub-area is in");
});

type LocationFormValues = z.infer<typeof locationSchema>;

interface LocationFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editingLocation?: LocationFlat | null;
  /** Start a new location as a sub-area of this site. */
  newAreaOf?: string;
}

/** What the parent of each level can be. */
const PARENT_LEVELS: Record<LocationLevel, readonly LocationLevel[]> = {
  REGION: ["REGION"],
  SITE: ["REGION"],
  AREA: ["SITE"],
};

const EMPTY_FORM = {
  name: "",
  code: "",
  address: "",
  level: "SITE",
  cityCode: "",
  districtCode: "",
  holdsStock: false,
  parentId: null,
  isActive: true,
  latitude: null,
  longitude: null,
  photoUrl: null,
  contactPhone: null,
  contactEmail: null,
} as const;

export default function LocationFormDialog({
  open,
  onClose,
  onSuccess,
  editingLocation,
  newAreaOf,
}: LocationFormDialogProps) {
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<LocationFormValues>({
    resolver: zodResolver(locationSchema),
    defaultValues: EMPTY_FORM,
  });

  const isActive = watch("isActive");
  const level = watch("level");
  const cityCode = watch("cityCode");

  const { data: cities = [], isError: citiesFailed } = useQuery({
    queryKey: ["ref", "cities"],
    queryFn: () => apiGet<CityOption[]>("/api/regions/cities"),
    enabled: open,
    staleTime: Infinity,
  });
  const { data: districts = [], isFetching: districtsLoading, isError: districtsFailed } = useQuery({
    queryKey: ["ref", "districts", cityCode],
    queryFn: () => apiGet<DistrictOption[]>(`/api/regions/cities/${cityCode}/districts`),
    enabled: open && cityCode !== "",
    staleTime: Infinity,
  });
  const cityOptions = useMemo(
    () => cities.map((c) => ({ value: c.code, label: `${c.name}, ${c.province.name}` })),
    [cities],
  );

  const changeLevel = (next: string) => {
    setValue("level", next as LocationLevel);
    // A parent that fits one level never fits the other.
    setValue("parentId", null);
    if (next !== "SITE") setValue("holdsStock", false);
    clearErrors();
  };
  const latitude = watch("latitude");
  const longitude = watch("longitude");

  // OpenStreetMap helper link — when both coords present, surface a "view on
  // map" link so users can sanity-check the pin without leaving copy-paste.
  const mapLink =
    latitude !== null && longitude !== null
      ? `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=18/${latitude}/${longitude}`
      : null;

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    if (!editingLocation) {
      reset(newAreaOf ? { ...EMPTY_FORM, level: "AREA", type: "OTHER", parentId: newAreaOf } : EMPTY_FORM);
      return;
    }
    reset({
      name: editingLocation.name,
      code: editingLocation.code,
      address: editingLocation.address ?? "",
      level: editingLocation.level,
      cityCode: editingLocation.district?.cityCode ?? "",
      districtCode: editingLocation.district?.code ?? "",
      holdsStock: editingLocation.holdsStock,
      type: editingLocation.type,
      parentId: editingLocation.parentId,
      isActive: editingLocation.isActive,
      latitude: editingLocation.latitude,
      longitude: editingLocation.longitude,
      photoUrl: editingLocation.photoUrl,
      contactPhone: editingLocation.contactPhone,
      contactEmail: editingLocation.contactEmail,
    });
  }, [open, editingLocation, newAreaOf, reset]);

  const onSubmit = async (values: LocationFormValues) => {
    setSubmitting(true);
    setSubmitError(null);
    const data = { ...values, districtCode: values.level === "SITE" ? values.districtCode : null };
    try {
      if (editingLocation) {
        await apiPut(`/api/locations/${editingLocation.id}`, data);
      } else {
        await apiPost("/api/locations", data);
      }
      void queryClient.invalidateQueries({ queryKey: referenceQueryKeys.locations() });
      onSuccess();
      onClose();
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, "The location could not be saved. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />

      {/* Dialog. max-h-[90vh] with internal scroll keeps the modal usable on
          short viewports now that we've grown the form. */}
      <div className="relative z-10 flex w-full max-w-2xl max-h-[90vh] flex-col rounded-lg border bg-card shadow-lg">
        <header className="border-b px-6 py-4">
          <h2 className="text-lg font-semibold">
            {editingLocation ? "Edit Location" : "Add Location"}
          </h2>
        </header>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {/* ── General ───────────────────────────────────────── */}
            <section className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                General
              </h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Level"
                  hint={LOCATION_LEVEL_OPTIONS.find((o) => o.value === level)?.description}
                >
                  <SelectField
                    value={level}
                    onValueChange={changeLevel}
                    options={LOCATION_LEVEL_OPTIONS}
                    aria-label="Level"
                    data-tour="location-level"
                  />
                </Field>
                <Field
                  label={level === "AREA" ? "Site" : "Region (optional)"}
                  error={errors.parentId?.message}
                >
                  <LocationTreePicker
                    value={watch("parentId")}
                    onChange={(id) => setValue("parentId", id, { shouldValidate: !!errors.parentId })}
                    levels={PARENT_LEVELS[level]}
                    excludeId={editingLocation?.id}
                    placeholder={level === "AREA" ? "Select site" : "None"}
                    clearLabel={level === "AREA" ? undefined : "None"}
                    invalid={!!errors.parentId}
                    aria-label={level === "AREA" ? "Site" : "Region"}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name" error={errors.name?.message}>
                  <input
                    {...register("name")}
                    className={inputCls(errors.name)}
                  />
                </Field>
                <Field label="Code" error={errors.code?.message}>
                  <input
                    {...register("code")}
                    className={inputCls(errors.code)}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Type" error={errors.type?.message}>
                  <select
                    {...register("type")}
                    defaultValue=""
                    className={inputCls(errors.type)}
                  >
                    <option value="" disabled>
                      Select type
                    </option>
                    {LOCATION_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </Field>
                {level === "SITE" && (
                  <label className="flex items-start gap-2 sm:mt-7">
                    <Checkbox
                      checked={watch("holdsStock")}
                      onCheckedChange={(checked) => setValue("holdsStock", checked)}
                      className="mt-0.5"
                    />
                    <span className="text-sm">
                      Keeps motorcycle stock
                      <span className="block text-xs text-muted-foreground">
                        Shows as a showroom in Stock Management. One per district.
                      </span>
                    </span>
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  onClick={() => setValue("isActive", !isActive)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
                    isActive ? "bg-primary" : "bg-muted",
                  )}
                >
                  <span
                    className={cn(
                      "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition-transform",
                      isActive ? "translate-x-5" : "translate-x-0",
                    )}
                  />
                </button>
                <label className="text-sm font-medium">Active</label>
                <span className="text-xs text-muted-foreground">
                  · Inactive locations cannot be chosen anywhere
                </span>
              </div>
            </section>

            {/* ── Address & coordinates ─────────────────────────── */}
            {level === "SITE" && (
            <section className="space-y-4 border-t pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Address & coordinates
              </h3>

              <Field label="Address">
                <input {...register("address")} className={inputCls(undefined)} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="City"
                  error={
                    errors.cityCode?.message ??
                    (citiesFailed ? "The cities could not be loaded." : undefined)
                  }
                >
                  <SelectField
                    value={cityCode}
                    onValueChange={(code) => {
                      setValue("cityCode", code);
                      setValue("districtCode", "");
                      clearErrors(["cityCode", "districtCode"]);
                    }}
                    options={cityOptions}
                    placeholder="Select city"
                    invalid={!!errors.cityCode}
                    aria-label="City"
                  />
                </Field>
                <Field
                  label="District (kecamatan)"
                  error={
                    errors.districtCode?.message ??
                    (districtsFailed ? "The districts could not be loaded." : undefined)
                  }
                >
                  <SelectField
                    value={watch("districtCode")}
                    onValueChange={(code) => {
                      setValue("districtCode", code);
                      clearErrors("districtCode");
                    }}
                    options={districts.map((d) => ({ value: d.code, label: d.name }))}
                    placeholder={
                      cityCode ? (districtsLoading ? "Loading…" : "Select district") : "Choose a city first"
                    }
                    disabled={!cityCode}
                    invalid={!!errors.districtCode}
                    aria-label="District"
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Latitude"
                  hint="Decimal degrees, e.g. -6.2088"
                  error={errors.latitude?.message}
                >
                  <input
                    {...register("latitude")}
                    type="number"
                    step="any"
                    placeholder="-90 to 90"
                    className={inputCls(errors.latitude)}
                  />
                </Field>
                <Field
                  label="Longitude"
                  hint="Decimal degrees, e.g. 106.8456"
                  error={errors.longitude?.message}
                >
                  <input
                    {...register("longitude")}
                    type="number"
                    step="any"
                    placeholder="-180 to 180"
                    className={inputCls(errors.longitude)}
                  />
                </Field>
              </div>
              {mapLink && (
                <a
                  href={mapLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  View pin on OpenStreetMap
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </section>
            )}

            {/* ── Contact ───────────────────────────────────────── */}
            <section className="space-y-4 border-t pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Contact & media
              </h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Contact phone"
                  error={errors.contactPhone?.message}
                >
                  <input
                    {...register("contactPhone")}
                    type="tel"
                    placeholder="+62 ..."
                    className={inputCls(errors.contactPhone)}
                  />
                </Field>
                <Field
                  label="Contact email"
                  error={errors.contactEmail?.message}
                >
                  <input
                    {...register("contactEmail")}
                    type="email"
                    placeholder="manager@example.com"
                    className={inputCls(errors.contactEmail)}
                  />
                </Field>
              </div>

              <Field
                label="Photo URL"
                hint="Single primary photo. Upload UI lands later."
                error={errors.photoUrl?.message}
              >
                <input
                  {...register("photoUrl")}
                  type="url"
                  placeholder="https://…"
                  className={inputCls(errors.photoUrl)}
                />
              </Field>
            </section>
          </div>

          {submitError && (
            <p role="alert" className="border-t bg-destructive/10 px-6 py-3 text-sm text-destructive">
              {submitError}
            </p>
          )}

          {/* Sticky actions */}
          <footer className="flex justify-end gap-2 border-t bg-card px-6 py-3">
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
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Save"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

// ── Form-field primitives (local to this file — small, single-use) ───

function inputCls(error: { message?: string } | undefined) {
  return cn(
    "w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40",
    error && "border-destructive",
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}

function Field({ label, hint, error, children }: FieldProps) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium">{label}</label>
      {children}
      {hint && !error && (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      )}
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}
