import { Router, type Router as RouterType } from 'express';
import { SMS_PERMISSIONS } from '@wedisense/shared';
import { asyncHandler } from '../../../utils/async-handler.js';
import { sendSuccess } from '../../../utils/response.js';
import { requireSmsPermission, getSmsAccess } from '../lib/access.js';
import { requireIdempotencyKey } from '../lib/idempotency.js';
import { uuidParam } from '../lib/params.js';
import {
  cancelRtoBookingSchema,
  changePlannedDateSchema,
  createRtoBookingSchema,
  listRtoBookingsQuerySchema,
} from './schema.js';
import * as service from './service.js';

const NOT_FOUND = { code: 'SMS_RTO_BOOKING_NOT_FOUND', message: 'RTO booking not found' } as const;

const router: RouterType = Router();

// GET /api/sms/rto-bookings — bookings waiting for pickup
router.get(
  '/',
  requireSmsPermission(SMS_PERMISSIONS.STOCK_VIEW),
  asyncHandler(async (req, res) => {
    const query = listRtoBookingsQuerySchema.parse(req.query);
    const { data, meta } = await service.listRtoBookings(query, getSmsAccess(req));
    sendSuccess(res, data, 200, meta);
  }),
);

// POST /api/sms/rto-bookings
router.post(
  '/',
  requireSmsPermission(SMS_PERMISSIONS.RTO_MANAGE),
  asyncHandler(async (req, res) => {
    const key = requireIdempotencyKey(req);
    const input = createRtoBookingSchema.parse(req.body);
    const access = getSmsAccess(req);
    const result = await service.createRtoBooking(key, input, access, { userId: access.userId });
    sendSuccess(res, result.body, result.statusCode);
  }),
);

// PUT /api/sms/rto-bookings/:id/planned-date
router.put(
  '/:id/planned-date',
  requireSmsPermission(SMS_PERMISSIONS.RTO_MANAGE),
  asyncHandler(async (req, res) => {
    const id = uuidParam(req, 'id', NOT_FOUND);
    const input = changePlannedDateSchema.parse(req.body);
    const access = getSmsAccess(req);
    const result = await service.changePlannedDate(id, input, access, { userId: access.userId });
    sendSuccess(res, result);
  }),
);

// PUT /api/sms/rto-bookings/:id/cancel
router.put(
  '/:id/cancel',
  requireSmsPermission(SMS_PERMISSIONS.RTO_MANAGE),
  asyncHandler(async (req, res) => {
    const id = uuidParam(req, 'id', NOT_FOUND);
    const key = requireIdempotencyKey(req);
    const input = cancelRtoBookingSchema.parse(req.body);
    const access = getSmsAccess(req);
    const result = await service.cancelRtoBooking(id, key, input, access, {
      userId: access.userId,
    });
    sendSuccess(res, result.body, result.statusCode);
  }),
);

export { router as smsRtoBookingsRouter };
