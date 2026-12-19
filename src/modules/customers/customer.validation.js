import { z } from 'zod';

const httpImageUrl = z.string().url().refine((value) => {
  const protocol = new URL(value).protocol;
  return protocol === 'http:' || protocol === 'https:';
}, 'Image must use HTTP or HTTPS.');
const base64Image = z.string()
  .max(900_000)
  .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i);

export const updateCustomerProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phoneNumber: z.string().trim().max(32).optional(),
  address: z.string().trim().max(500).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one profile field must be provided.',
});

export const updateCustomerImageSchema = z.object({
  image: z.union([httpImageUrl, base64Image]).nullable(),
}).strict();
