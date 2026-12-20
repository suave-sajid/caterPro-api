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

const managerEventDateFrom = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a valid calendar date.')
  .refine(hasValidCalendarDate, 'Must be a valid calendar date.')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));
const managerEventDateTo = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a valid calendar date.')
  .refine(hasValidCalendarDate, 'Must be a valid calendar date.')
  .transform((value) => new Date(`${value}T23:59:59.999Z`));

export const bookingListQuerySchema = z.object({
  ...paginationFields,
  bookingStatus: z.enum(['pending', 'confirmed', 'rejected', 'completed', 'cancelled']).optional(),
  paymentStatus: z.enum(['not_due', 'due', 'paid']).optional(),
  eventDateFrom: managerEventDateFrom.optional(),
  eventDateTo: managerEventDateTo.optional(),
  sort: z.enum([
    'created_desc',
    'created_asc',
    'event_date_asc',
    'event_date_desc',
  ]).default('created_desc'),
}).strict().refine(
  ({ eventDateFrom, eventDateTo }) => !eventDateFrom
    || !eventDateTo
    || eventDateFrom <= eventDateTo,
  {
    path: ['eventDateTo'],
    message: 'eventDateTo must be on or after eventDateFrom.',
  },
);

export const upcomingBookingQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(5),
}).strict();

export const managerBookingQuerySchema = z.object({
  ...paginationFields,
  search: z.string().trim().min(1).max(100).optional(),
  bookingStatus: z.enum(['pending', 'confirmed', 'rejected', 'completed', 'cancelled']).optional(),
  eventDateFrom: managerEventDateFrom.optional(),
  eventDateTo: managerEventDateTo.optional(),
}).strict().refine(
  ({ eventDateFrom, eventDateTo }) => !eventDateFrom
    || !eventDateTo
    || eventDateFrom <= eventDateTo,
  {
    path: ['eventDateTo'],
    message: 'eventDateTo must be on or after eventDateFrom.',
  },
);

export const managerEventQuerySchema = z.object({
  ...paginationFields,
  search: z.string().trim().min(1).max(100).optional(),
  eventStatus: z.enum(['confirmed', 'preparation', 'in_progress', 'completed']).optional(),
  eventDateFrom: managerEventDateFrom.optional(),
  eventDateTo: managerEventDateTo.optional(),
}).strict().refine(
  ({ eventDateFrom, eventDateTo }) => !eventDateFrom
    || !eventDateTo
    || eventDateFrom <= eventDateTo,
  {
    path: ['eventDateTo'],
    message: 'eventDateTo must be on or after eventDateFrom.',
  },
);

export const updateEventProgressSchema = z.object({
  eventStatus: z.enum(['preparation', 'in_progress', 'completed']),
}).strict();

export const adminBookingQuerySchema = z.object({
  ...paginationFields,
  managerId: z.string().trim().min(1).max(128).optional(),
  eventDateFrom: z.string().datetime({ offset: true })
    .refine(hasValidCalendarDate, 'Must be a valid calendar date.')
    .transform((value) => new Date(value))
    .optional(),
  eventDateTo: z.string().datetime({ offset: true })
    .refine(hasValidCalendarDate, 'Must be a valid calendar date.')
    .transform((value) => new Date(value))
    .optional(),
  bookingStatus: z.enum(['pending', 'confirmed', 'rejected', 'completed', 'cancelled']).optional(),
  paymentStatus: z.enum(['not_due', 'due', 'paid']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  customerName: z.string().trim().min(1).max(100).optional(),
}).strict().refine(
  ({ eventDateFrom, eventDateTo }) => !eventDateFrom
    || !eventDateTo
    || eventDateFrom <= eventDateTo,
  {
    path: ['eventDateTo'],
    message: 'eventDateTo must be on or after eventDateFrom.',
  },
);
