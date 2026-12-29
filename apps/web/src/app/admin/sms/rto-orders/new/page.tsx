"use client";

/**
 * Book one unit for an approved RTO customer. There is no SPK, and the
 * contract number is only typed on the handover day, when the contract exists.
 */

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGet } from "@/lib/api";
import { newIdempotencyKey, smsPost, toSmsError } from "@/lib/sms/client";
import { maxPlannedPickupDate, todayInputValue } from "@/lib/sms/labels";
import { useShowroom, ShowroomSwitcher } from "@/components/sms/showroom-context";
import { PeoplePicker, VinPicker } from "@/components/sms/orders/pickers";
import type { BookingConflictDetail, PersonOption, UnitPickerResult } from "@/lib/sms/orders-types";
import type { CreateRtoBookingResult } from "@/lib/sms/rto-types";

/** The chosen unit, tied to the showroom it was chosen at. */
interface UnitChoice {
  showroomId: string;
  unit: UnitPickerResult | null;
  conflict: BookingConflictDetail | null;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-destructive">{message}</p>;
}

function NewRtoBookingInner() {
  const { showroom, can, canAt, selectShowroom } = useShowroom();
  const router = useRouter();
  const prefillUnitId = useSearchParams().get("unitId");

  const [idempotencyKey, setIdempotencyKey] = useState(() => newIdempotencyKey());
  const [choice, setChoice] = useState<UnitChoice | null>(null);
  const [salesPerson, setSalesPerson] = useState<PersonOption | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [plannedDate, setPlannedDate] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerIdNumber, setCustomerIdNumber] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Opened from a VIN card: start with that unit, at the showroom it stands in.
  const [prefilled, setPrefilled] = useState(!prefillUnitId);
  useEffect(() => {
    if (prefilled) return;
    let cancelled = false;
    void (async () => {
      try {
        const unit = await apiGet<UnitPickerResult>(`/api/sms/units/${prefillUnitId}`);
        if (cancelled) return;
        const at = unit.physicalLocation?.id;
        if (at && unit.status === "AVAILABLE" && canAt("sms-rto:manage", at)) {
          selectShowroom(at);
          setChoice({ showroomId: at, unit, conflict: null });
        } else {
          setGlobalError(`${unit.vin} is not ready to be booked for RTO. Choose another unit.`);
        }
      } catch {
        if (!cancelled) setGlobalError("Could not load the unit. Search for its VIN below.");
      } finally {
        if (!cancelled) setPrefilled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [prefilled, prefillUnitId, canAt, selectShowroom]);

  if (!showroom) return null;

  if (!prefilled) {
    return <FormSkeleton />;
  }

  // Switching showroom drops the unit: it stands in the other showroom.
  const current = choice?.showroomId === showroom.id ? choice : null;
  const unit = current?.unit ?? null;
  const conflict = current?.conflict ?? null;

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (!unit) errors.unit = "Choose a unit from the search results.";
    if (!salesPerson) errors.salesPerson = "Sales person is required.";
    if (!customerName.trim()) errors.customerName = "Customer name is required.";
    if (!plannedDate) errors.plannedDate = "Planned pickup date is required.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || !unit || !salesPerson) return;

    setSubmitting(true);
    setGlobalError(null);
    try {
      await smsPost<CreateRtoBookingResult>(
        "/api/sms/rto-bookings",
        {
          showroomId: showroom.id,
          unitId: unit.id,
          salesUserId: salesPerson.id,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || undefined,
          customerIdNumber: customerIdNumber.trim() || undefined,
          plannedHandoverDate: plannedDate,
          notes: notes.trim() || undefined,
        },
        idempotencyKey,
      );
      toast.success(`${unit.vin} booked for ${customerName.trim()}.`);
      router.push("/admin/sms/rto-orders");
    } catch (err) {
      const smsErr = toSmsError(err, "Failed to create the booking.");
      if (smsErr.code === "SMS_BOOKING_CONFLICT") {
        // The payload changes once another unit is chosen.
        setIdempotencyKey(newIdempotencyKey());
        const conflicts = smsErr.details as unknown as BookingConflictDetail[];
        setChoice({
          showroomId: showroom.id,
          unit,
          conflict: conflicts.find((c) => c.unitId === unit.id) ?? null,
        });
        setGlobalError("This unit can no longer be booked. Choose another one.");
      } else if (smsErr.code === "SMS_SALES_USER_NOT_FOUND") {
        setFieldErrors({ salesPerson: "Selected user not found or inactive." });
      } else {
        setGlobalError(smsErr.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 md:p-6">
      <nav className="mb-4 text-sm text-muted-foreground">
        <Link href="/admin/sms" className="hover:text-foreground">Stock</Link>
        {" / "}
        <Link href="/admin/sms/rto-orders" className="hover:text-foreground">RTO Orders</Link>
        {" / "}
        <span className="text-foreground">New RTO booking</span>
      </nav>

      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">New RTO booking</h1>
        <ShowroomSwitcher />
      </div>
      <p className="mb-5 max-w-prose text-sm text-muted-foreground">
        Hold a motorcycle for an approved RTO customer. The contract number is entered on the
        handover day.
      </p>

      {!can("sms-rto:manage") ? (
        <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
          You cannot book RTO units at {showroom.name}.
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="mx-auto max-w-2xl space-y-6">
          <div className="space-y-4 rounded-lg border bg-card p-5">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Unit <span className="text-destructive">*</span>
              </label>
              <VinPicker
                key={showroom.id}
                showroomId={showroom.id}
                value={unit}
                excludeIds={NO_EXCLUSIONS}
                conflict={conflict}
                onSelect={(next) =>
                  setChoice({ showroomId: showroom.id, unit: next, conflict: null })
                }
              />
              <FieldError message={fieldErrors.unit} />
            </div>

            <div>
              <label htmlFor="rto-customer-name" className="mb-1 block text-sm font-medium">
                Customer name <span className="text-destructive">*</span>
              </label>
              <input
                id="rto-customer-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Full name"
                maxLength={255}
                className={`w-full rounded-md border bg-background px-3 py-2 text-sm ${fieldErrors.customerName ? "border-destructive" : ""}`}
              />
              <FieldError message={fieldErrors.customerName} />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Sales person <span className="text-destructive">*</span>
              </label>
              <PeoplePicker
                value={salesPerson}
                onSelect={setSalesPerson}
                error={fieldErrors.salesPerson}
              />
              <FieldError message={fieldErrors.salesPerson} />
            </div>

            <div>
              <label htmlFor="rto-planned-date" className="mb-1 block text-sm font-medium">
                Planned pickup date <span className="text-destructive">*</span>
              </label>
              <input
                id="rto-planned-date"
                type="date"
                value={plannedDate}
                min={todayInputValue()}
                max={maxPlannedPickupDate()}
                onChange={(e) => setPlannedDate(e.target.value)}
                className={`w-full rounded-md border bg-background px-3 py-2 text-sm ${fieldErrors.plannedDate ? "border-destructive" : ""}`}
              />
              <FieldError message={fieldErrors.plannedDate} />
              <p className="mt-1 text-xs text-muted-foreground">
                The dashboard reminds you on this day. You can change it later.
              </p>
            </div>
          </div>

          <div className="space-y-4 rounded-lg border bg-card p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Optional
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rto-customer-phone" className="mb-1 block text-sm font-medium">
                  Customer phone
                </label>
                <input
                  id="rto-customer-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="e.g. 081234567890"
                  maxLength={50}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="rto-customer-id" className="mb-1 block text-sm font-medium">
                  Customer ID number
                </label>
                <input
                  id="rto-customer-id"
                  type="text"
                  value={customerIdNumber}
                  onChange={(e) => setCustomerIdNumber(e.target.value)}
                  placeholder="KTP / identity number"
                  maxLength={100}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="rto-notes" className="mb-1 block text-sm font-medium">Notes</label>
              <textarea
                id="rto-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={2000}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          {globalError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {globalError}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3">
            <Link
              href="/admin/sms/rto-orders"
              className="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium hover:bg-accent"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting || conflict !== null}
              data-tour="sms-rto-booking-submit"
              className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Booking…" : "Book for RTO"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// A stable reference: the picker searches again whenever this array changes.
const NO_EXCLUSIONS: string[] = [];

function FormSkeleton() {
  return (
    <div className="p-4 md:p-6">
      <Skeleton className="mb-4 h-8 w-48" />
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-64 rounded-lg" />
        <Skeleton className="h-32 rounded-lg" />
      </div>
    </div>
  );
}

export default function NewRtoBookingPage() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <NewRtoBookingInner />
    </Suspense>
  );
}
