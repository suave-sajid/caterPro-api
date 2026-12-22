import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import bookingIssueController from './booking-issue.controller.js';
import {
  adminBookingIssueListQuerySchema,
  bookingIssueIdParamsSchema,
  createBookingIssueSchema,
  customerBookingIssueListQuerySchema,
  updateBookingIssueNotesSchema,
  updateBookingIssueStatusSchema,
} from './booking-issue.validation.js';

export function createBookingIssueRouter({
  controller = bookingIssueController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();
  const customerOnly = [authenticate, authorize('customer')];
  const adminOnly = [authenticate, authorize('admin')];

  router.post(
    '/customer/booking-issues',
    ...customerOnly,
    validateRequest(createBookingIssueSchema),
    controller.create,
  );
  router.get(
    '/customer/booking-issues',
    ...customerOnly,
    validateRequest(customerBookingIssueListQuerySchema, 'query'),
    controller.listMine,
  );
  router.get(
    '/customer/booking-issues/:id',
    ...customerOnly,
    validateRequest(bookingIssueIdParamsSchema, 'params'),
    controller.getMineById,
  );

  router.get(
    '/admin/booking-issues/summary',
    ...adminOnly,
    controller.summary,
  );
  router.get(
    '/admin/booking-issues',
    ...adminOnly,
    validateRequest(adminBookingIssueListQuerySchema, 'query'),
    controller.listForAdmin,
  );
  router.get(
    '/admin/booking-issues/:id',
    ...adminOnly,
    validateRequest(bookingIssueIdParamsSchema, 'params'),
    controller.getForAdmin,
  );
  router.patch(
    '/admin/booking-issues/:id/status',
    ...adminOnly,
    validateRequest(bookingIssueIdParamsSchema, 'params'),
    validateRequest(updateBookingIssueStatusSchema),
    controller.updateStatus,
  );
  router.patch(
    '/admin/booking-issues/:id/notes',
    ...adminOnly,
    validateRequest(bookingIssueIdParamsSchema, 'params'),
    validateRequest(updateBookingIssueNotesSchema),
    controller.updateNotes,
  );

  return router;
}

export default createBookingIssueRouter();
