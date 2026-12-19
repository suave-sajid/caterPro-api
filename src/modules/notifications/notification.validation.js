import { z } from 'zod';

export const notificationIdParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.'),
}).strict();

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
