import { Router, type Router as RouterType } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendSuccess } from '../../utils/response.js';
import * as regionService from './service.js';

const router: RouterType = Router();

const cityParamsSchema = z.object({ code: z.string().regex(/^\d{2}\.\d{2}$/) });

// GET /api/regions/cities — every city and regency, for the city dropdown.
router.get(
  '/cities',
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await regionService.listCities());
  }),
);

// GET /api/regions/cities/:code/districts — the districts of one city.
router.get(
  '/cities/:code/districts',
  asyncHandler(async (req, res) => {
    const { code } = cityParamsSchema.parse(req.params);
    sendSuccess(res, await regionService.listDistricts(code));
  }),
);

export { router as regionRouter };
