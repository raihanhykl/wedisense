import type { LocationRef, PersonRef, VariantRef } from '../orders/types.js';

/** A motorcycle held for an RTO customer who has not collected it yet. */
export interface RtoBookingRow {
  /** The order id; an RTO booking always has exactly one unit. */
  id: string;
  unit: { id: string; vin: string; variant: VariantRef };
  showroom: LocationRef;
  sales: PersonRef | null;
  createdBy: PersonRef;
  customerName: string;
  customerPhone: string | null;
  /** Null unless the caller holds sms-customers:view at the showroom. */
  customerIdNumber: string | null;
  /** Null only for an opening-balance booking imported without a date. */
  plannedHandoverDate: Date | null;
  /** The planned date has passed. */
  overdue: boolean;
  bookedAt: Date;
  notes: string | null;
  isOpeningBalance: boolean;
}
