import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.');
const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

function hasValidCalendarDate(value) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export const bookingIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const createBookingSchema = z.object({
  packageId: objectId,
  eventDate: z.string().datetime({ offset: true })
    .refine(hasValidCalendarDate, {
      message: 'Event date must be a valid calendar date.',
    })
    .refine((value) => new Date(value).getTime() > Date.now(), {
      message: 'Event date must be in the future.',
    })
    .transform((value) => new Date(value)),
  eventLocation: z.string().trim().min(2).max(500),
  guestCount: z.number().int().min(1).max(100000),
  specialRequests: z.string().trim().max(2000).optional().default(''),
}).strict();

export const bookingListQuerySchema = z.object(paginationFields).strict();
