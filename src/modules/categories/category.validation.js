import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.');

const name = z.string().trim().min(2).max(80);
const description = z.string().trim().max(1000).optional();
const image = z.string().url().max(2048).refine((value) => (
  ['http:', 'https:'].includes(new URL(value).protocol)
), 'Image URLs must use HTTP or HTTPS.');

export const categoryIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const createCategorySchema = z.object({
  name,
  description,
  image: image.optional(),
}).strict();

export const updateCategorySchema = z.object({
  name: name.optional(),
  description,
  image: image.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'Provide at least one field to update.',
});

export const categoryStatusSchema = z.object({
  isActive: z.boolean(),
}).strict();
