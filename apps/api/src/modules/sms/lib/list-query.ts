import { z } from 'zod';

/**
 * Shared pieces of the list endpoints: date-range filters and sort direction.
 *
 * A date in a filter is a calendar day in the business time zone (WIB), not a
 * UTC day. "1 March" on a timestamp column therefore starts at 17:00 UTC on
 * 28 February.
 */

const BUSINESS_TIME_ZONE = process.env['JOB_TIMEZONE'] ?? 'Asia/Jakarta';
const DAY_MS = 24 * 60 * 60 * 1000;

function isCalendarDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export const filterDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD')
  .refine(isCalendarDate, 'Must be a valid date');

export const sortOrderSchema = z.enum(['asc', 'desc']);
export type SortOrder = z.infer<typeof sortOrderSchema>;

/** Spread into a list query schema. Both ends are optional and inclusive. */
export const dateRangeFields = {
  dateFrom: filterDateSchema.optional(),
  dateTo: filterDateSchema.optional(),
};

/** The instant at which a business day starts. */
export function startOfBusinessDay(date: string): Date {
  const utcMidnight = new Date(`${date}T00:00:00.000Z`);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(utcMidnight);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return new Date(utcMidnight.getTime() - (local - utcMidnight.getTime()));
}

/** Range for a timestamp column. Undefined when neither end is given. */
export function timestampRange(
  from: string | undefined,
  to: string | undefined,
): { gte?: Date; lt?: Date } | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: startOfBusinessDay(from) } : {}),
    ...(to ? { lt: new Date(startOfBusinessDay(to).getTime() + DAY_MS) } : {}),
  };
}

/** Range for a `@db.Date` column. Undefined when neither end is given. */
export function dateColumnRange(
  from: string | undefined,
  to: string | undefined,
): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
    ...(to ? { lte: new Date(`${to}T00:00:00.000Z`) } : {}),
  };
}
