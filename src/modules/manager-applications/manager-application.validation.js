import { z } from 'zod';

const contactNumber = z.string()
  .trim()
  .min(7)
  .max(32)
  .regex(/^\+?[0-9][0-9\s().-]{5,24}$/, 'Enter a valid contact number.')
  .refine((value) => {
    const digitCount = value.replace(/\D/g, '').length;
    return digitCount >= 7 && digitCount <= 15;
  }, 'Contact number must contain 7 to 15 digits.');

export const managerApplicationBodySchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  businessDescription: z.string().trim().max(2000).optional().default(''),
  businessContactNumber: contactNumber,
  businessAddress: z.string().trim().min(2).max(500),
}).strict();

export const managerApplicationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
}).strict();

export const managerApplicationUserParamsSchema = z.object({
  userId: z.string().trim().min(1).max(128),
}).strict();

export const managerApplicationDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
}).strict();
