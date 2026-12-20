import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.');
const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

function hasValidCalendarDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

const paymentDateFrom = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a valid calendar date.')
  .refine(hasValidCalendarDate, 'Must be a valid calendar date.')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));
const paymentDateTo = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a valid calendar date.')
  .refine(hasValidCalendarDate, 'Must be a valid calendar date.')
  .transform((value) => new Date(`${value}T23:59:59.999Z`));

export const checkoutSchema = z.object({
  bookingId: objectId,
}).strict();

export const customerPaymentListQuerySchema = z.object({
  ...paginationFields,
  search: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['pending', 'paid', 'failed', 'cancelled', 'refunded']).optional(),
  paymentDateFrom: paymentDateFrom.optional(),
  paymentDateTo: paymentDateTo.optional(),
}).strict().refine(
  ({ paymentDateFrom: from, paymentDateTo: to }) => !from || !to || from <= to,
  {
    path: ['paymentDateTo'],
    message: 'paymentDateTo must be on or after paymentDateFrom.',
  },
);

export const customerPaymentIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const customerBookingPaymentParamsSchema = z.object({
  id: objectId,
}).strict();
