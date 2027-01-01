import { describe, it, expect, vi, beforeEach } from 'vitest';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';

const { findMany, count } = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn() }));
vi.mock('../../lib/prisma.js', () => ({ prisma: { printJob: { findMany, count } } }));

import { labelRouter as router } from './router.js';
import { errorHandler } from '../../middleware/error-handler.js';
import type { AuthenticatedUser } from '../auth/types.js';

function app(permissions: string[]) {
  const server = express();
  server.use((req: Request, _res: Response, next: NextFunction) => {
    req.user = { id: 'u1', permissions } as unknown as AuthenticatedUser;
    next();
  });
  server.use('/api', router);
  server.use(errorHandler);
  return server;
}

describe('GET /api/print-jobs', () => {
  beforeEach(() => {
    findMany.mockReset().mockResolvedValue([{ id: 'job-11' }]);
    count.mockReset().mockResolvedValue(11);
  });

  it('returns the requested page with its totals', async () => {
    const res = await request(app(['assets:print'])).get('/api/print-jobs?page=2&limit=10');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{ id: 'job-11' }]);
    expect(res.body.meta).toEqual({ page: 2, limit: 10, total: 11, totalPages: 2 });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 10, take: 10 }));
  });

  it('rejects an invalid page', async () => {
    const res = await request(app(['assets:print'])).get('/api/print-jobs?page=0');
    expect(res.status).toBe(422);
  });

  it('needs the print permission', async () => {
    const res = await request(app(['assets:read'])).get('/api/print-jobs');
    expect(res.status).toBe(403);
    expect(findMany).not.toHaveBeenCalled();
  });
});
