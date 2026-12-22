import { z } from 'zod';

const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.');

export const transactionListQuerySchema = z.object({
  ...paginationFields,
  paymentStatus: z.enum(['not_due', 'due', 'paid']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
}).strict();

export const awaitingPaymentQuerySchema = z.object(paginationFields).strict();

export const customerListQuerySchema = z.object({
  ...paginationFields,
  search: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['active', 'inactive']).optional(),
}).strict();

export const customerBookingHistoryQuerySchema = z.object(paginationFields).strict();

export const customerIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
}).strict();

export const transactionIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const refundRequestSchema = z.object({
  reason: z.enum(['requested_by_customer', 'duplicate', 'fraudulent']),
}).strict();
