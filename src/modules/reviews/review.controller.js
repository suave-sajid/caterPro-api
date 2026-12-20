import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import reviewService from './review.service.js';

export function createReviewController(service = reviewService) {
  return {
    listFeatured: asyncHandler(async (_req, res) => {
      const reviews = await service.listFeatured();
      res.status(200).json(success('Featured testimonials retrieved.', reviews));
    }),

    listMine: asyncHandler(async (req, res) => {
      const reviews = await service.listMine(req.validatedQuery, req.authUser.id);
      res.status(200).json(success('Your reviews retrieved.', reviews));
    }),

    getForBooking: asyncHandler(async (req, res) => {
      const review = await service.getForBooking(
        req.params.bookingId,
        req.authUser.id,
      );
      res.status(200).json(success('Booking review retrieved.', review));
    }),

    create: asyncHandler(async (req, res) => {
      const review = await service.create(req.body, req.authUser.id);
      res.status(201).json(success('Review created.', review));
    }),

    getMineById: asyncHandler(async (req, res) => {
      const review = await service.getMineById(req.params.id, req.authUser.id);
      res.status(200).json(success('Review retrieved.', review));
    }),

    update: asyncHandler(async (req, res) => {
      const review = await service.update(
        req.params.id,
        req.body,
        req.authUser.id,
      );
      res.status(200).json(success('Review updated.', review));
    }),

    delete: asyncHandler(async (req, res) => {
      const result = await service.delete(req.params.id, req.authUser.id);
      res.status(200).json(success('Review deleted.', result));
    }),

    listForAdmin: asyncHandler(async (req, res) => {
      const reviews = await service.listForAdmin(req.validatedQuery);
      res.status(200).json(success('Reviews retrieved.', reviews));
    }),

    hideForAdmin: asyncHandler(async (req, res) => {
      const review = await service.hideForAdmin(req.params.id);
      res.status(200).json(success('Review hidden.', review));
    }),
  };
}

export default createReviewController();
