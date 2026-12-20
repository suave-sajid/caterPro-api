import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.');
const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const rating = z.number().int().min(1).max(5);
const comment = z.string().trim().min(3).max(2000);

export const reviewIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const bookingReviewParamsSchema = z.object({
  bookingId: objectId,
}).strict();

export const createReviewSchema = z.object({
  bookingId: objectId,
  rating,
  comment,
}).strict();

export const updateReviewSchema = z.object({
  rating: rating.optional(),
  comment: comment.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one review field must be provided.',
});

export const reviewListQuerySchema = z.object({
  ...paginationFields,
}).strict();

export const adminReviewListQuerySchema = z.object({
  ...paginationFields,
  isHidden: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
}).strict();
