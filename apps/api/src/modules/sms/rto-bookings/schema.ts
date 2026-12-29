import { z } from 'zod';
import { dateRangeFields, sortOrderSchema } from '../lib/list-query.js';

const businessDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD');

// ── POST /api/sms/rto-bookings ───────────────────────────────────────────────

/**
 * No SPK and no contract number: an RTO booking happens before the contract
 * exists. One booking holds one unit, because one contract covers one VIN.
 */
export const createRtoBookingSchema = z.object({
  showroomId: z.string().uuid('showroomId must be a valid UUID'),
  unitId: z.string().uuid('unitId must be a valid UUID'),
  salesUserId: z.string().uuid('salesUserId must be a valid UUID'),
  customerName: z.string().trim().min(1, 'customerName is required').max(255),
  customerPhone: z.string().max(50).optional(),
  customerIdNumber: z.string().max(100).optional(),
  /** Day the customer plans to collect the motorcycle; today up to one year ahead. */
  plannedHandoverDate: businessDate,
  notes: z.string().max(2000).optional(),
});

// ── PUT /api/sms/rto-bookings/:id/planned-date ───────────────────────────────

export const changePlannedDateSchema = z.object({
  plannedHandoverDate: businessDate,
});

// ── PUT /api/sms/rto-bookings/:id/cancel ─────────────────────────────────────

export const cancelRtoBookingSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'reason must be at least 3 characters')
    .max(500, 'reason must be at most 500 characters'),
});

// ── GET /api/sms/rto-bookings ────────────────────────────────────────────────

export const listRtoBookingsQuerySchema = z.object({
  showroomId: z.string().uuid().optional(),
  search: z.string().max(255).optional(),
  salesUserId: z.string().uuid().optional(),
  /** 'true' = only bookings whose planned pickup day has passed. */
  overdue: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** Applies to the planned pickup day. */
  ...dateRangeFields,
  sortBy: z.enum(['plannedHandoverDate', 'customerName']).default('plannedHandoverDate'),
  sortOrder: sortOrderSchema.default('asc'),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().optional(),
});

// ── Inferred types ───────────────────────────────────────────────────────────

export type CreateRtoBookingInput = z.infer<typeof createRtoBookingSchema>;
export type ChangePlannedDateInput = z.infer<typeof changePlannedDateSchema>;
export type CancelRtoBookingInput = z.infer<typeof cancelRtoBookingSchema>;
export type ListRtoBookingsQuery = z.infer<typeof listRtoBookingsQuerySchema>;
