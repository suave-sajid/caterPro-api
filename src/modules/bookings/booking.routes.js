import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import bookingController from './booking.controller.js';
import {
  bookingIdParamsSchema,
  bookingListQuerySchema,
  managerBookingQuerySchema,
  managerEventQuerySchema,
  updateEventProgressSchema,
  adminBookingQuerySchema,
  createBookingSchema,
} from './booking.validation.js';

export function createBookingRouter({
  controller = bookingController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.post(
    '/',
    authenticate,
    authorize('customer'),
    validateRequest(createBookingSchema),
    controller.create,
  );
  router.get(
    '/mine',
    authenticate,
    authorize('customer'),
    validateRequest(bookingListQuerySchema, 'query'),
    controller.listMine,
  );
  router.get(
    '/received',
    authenticate,
    authorize('catering-manager'),
    validateRequest(managerBookingQuerySchema, 'query'),
    controller.listReceived,
  );
  router.get(
    '/received/:id',
    authenticate,
    authorize('catering-manager'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.getReceivedById,
  );
  router.get(
    '/events',
    authenticate,
    authorize('catering-manager'),
    validateRequest(managerEventQuerySchema, 'query'),
    controller.listEvents,
  );
  router.get(
    '/events/:id',
    authenticate,
    authorize('catering-manager'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.getEventById,
  );
  router.patch(
    '/events/:id/progress',
    authenticate,
    authorize('catering-manager'),
    validateRequest(bookingIdParamsSchema, 'params'),
    validateRequest(updateEventProgressSchema),
    controller.updateEventProgress,
  );
  router.get(
    '/admin',
    authenticate,
    authorize('admin'),
    validateRequest(adminBookingQuerySchema, 'query'),
    controller.listAll,
  );
  router.get(
    '/admin/:id',
    authenticate,
    authorize('admin'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.getAdminById,
  );
  router.get(
    '/:id',
    authenticate,
    authorize('customer'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.getMineById,
  );
  router.patch(
    '/:id/cancel',
    authenticate,
    authorize('customer'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.cancel,
  );
  router.patch(
    '/:id/confirm',
    authenticate,
    authorize('catering-manager'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.confirm,
  );
  router.patch(
    '/:id/reject',
    authenticate,
    authorize('catering-manager'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.reject,
  );
  router.patch(
    '/:id/complete',
    authenticate,
    authorize('catering-manager'),
    validateRequest(bookingIdParamsSchema, 'params'),
    controller.complete,
  );

  return router;
}

export default createBookingRouter();
