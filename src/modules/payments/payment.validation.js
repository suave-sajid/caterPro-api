import { z } from 'zod';

export const checkoutSchema = z.object({
  bookingId: z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.'),
}).strict();
