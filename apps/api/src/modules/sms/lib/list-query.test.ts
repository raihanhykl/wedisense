import { describe, expect, it } from 'vitest';
import {
  dateColumnRange,
  filterDateSchema,
  startOfBusinessDay,
  timestampRange,
} from './list-query.js';

describe('list-query', () => {
  it('accepts real calendar dates only', () => {
    expect(filterDateSchema.safeParse('2026-02-28').success).toBe(true);
    expect(filterDateSchema.safeParse('2026-02-31').success).toBe(false);
    expect(filterDateSchema.safeParse('28/02/2026').success).toBe(false);
  });

  it('starts a business day at midnight WIB', () => {
    expect(startOfBusinessDay('2026-03-01').toISOString()).toBe('2026-02-28T17:00:00.000Z');
  });

  it('includes the whole last day of a timestamp range', () => {
    expect(timestampRange('2026-03-01', '2026-03-01')).toEqual({
      gte: new Date('2026-02-28T17:00:00.000Z'),
      lt: new Date('2026-03-01T17:00:00.000Z'),
    });
  });

  it('leaves an open end open and returns undefined without any end', () => {
    expect(timestampRange(undefined, '2026-03-01')).toEqual({
      lt: new Date('2026-03-01T17:00:00.000Z'),
    });
    expect(timestampRange(undefined, undefined)).toBeUndefined();
    expect(dateColumnRange(undefined, undefined)).toBeUndefined();
  });

  it('compares date columns as plain dates', () => {
    expect(dateColumnRange('2026-03-01', '2026-03-05')).toEqual({
      gte: new Date('2026-03-01T00:00:00.000Z'),
      lte: new Date('2026-03-05T00:00:00.000Z'),
    });
  });
});
