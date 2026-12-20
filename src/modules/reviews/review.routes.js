import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import reviewController from './review.controller.js';
import {
  adminReviewListQuerySchema,
  bookingReviewParamsSchema,
  createReviewSchema,
  reviewIdParamsSchema,
  reviewListQuerySchema,
  updateReviewSchema,
} from './review.validation.js';

export function createReviewRouter({
  controller = reviewController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.get('/featured', controller.listFeatured);
  router.get(
    '/admin',
    authenticate,
    authorize('admin'),
    validateRequest(adminReviewListQuerySchema, 'query'),
    controller.listForAdmin,
  );
  router.patch(
    '/admin/:id/hide',
    authenticate,
    authorize('admin'),
    validateRequest(reviewIdParamsSchema, 'params'),
    controller.hideForAdmin,
  );

  router.get(
    '/mine',
    authenticate,
    authorize('customer'),
    validateRequest(reviewListQuerySchema, 'query'),
    controller.listMine,
  );
  router.get(
    '/booking/:bookingId',
    authenticate,
    authorize('customer'),
    validateRequest(bookingReviewParamsSchema, 'params'),
    controller.getForBooking,
  );
  router.post(
    '/',
    authenticate,
    authorize('customer'),
    validateRequest(createReviewSchema),
    controller.create,
  );
  router.get(
    '/:id',
    authenticate,
    authorize('customer'),
    validateRequest(reviewIdParamsSchema, 'params'),
    controller.getMineById,
  );
  router.patch(
    '/:id',
    authenticate,
    authorize('customer'),
    validateRequest(reviewIdParamsSchema, 'params'),
    validateRequest(updateReviewSchema),
    controller.update,
  );
  router.delete(
    '/:id',
    authenticate,
    authorize('customer'),
    validateRequest(reviewIdParamsSchema, 'params'),
    controller.delete,
  );

  return router;
}

export default createReviewRouter();
