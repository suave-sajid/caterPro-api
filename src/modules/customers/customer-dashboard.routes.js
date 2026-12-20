import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import bookingController from '../bookings/booking.controller.js';
import {
  bookingIdParamsSchema,
  bookingListQuerySchema,
  upcomingBookingQuerySchema,
} from '../bookings/booking.validation.js';
import customerController from './customer.controller.js';

export function createCustomerDashboardRouter({
  customersController = customerController,
  bookingsController = bookingController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.use(authenticate, authorize('customer'));

  router.get('/dashboard/overview', customersController.getDashboardOverview);
  router.get(
    '/bookings/upcoming',
    validateRequest(upcomingBookingQuerySchema, 'query'),
    bookingsController.listUpcomingMine,
  );
  router.get(
    '/bookings',
    validateRequest(bookingListQuerySchema, 'query'),
    bookingsController.listMine,
  );
  router.get(
    '/bookings/:id',
    validateRequest(bookingIdParamsSchema, 'params'),
    bookingsController.getMineById,
  );
  router.patch(
    '/bookings/:id/cancel',
    validateRequest(bookingIdParamsSchema, 'params'),
    bookingsController.cancel,
  );

  return router;
}

export default createCustomerDashboardRouter();
