import { z } from 'zod';
import {
  bookingIssueStatuses,
  bookingIssueTypes,
} from './booking-issue.model.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.');
const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const closedStatuses = ['Resolved', 'Dismissed'];

export const bookingIssueIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const createBookingIssueSchema = z.object({
  bookingId: objectId,
  type: z.enum(bookingIssueTypes),
  description: z.string().trim().min(1).max(5000),
}).strict();

export const customerBookingIssueListQuerySchema = z.object({
  ...paginationFields,
}).strict();

export const adminBookingIssueListQuerySchema = z.object({
  ...paginationFields,
  search: z.string().trim().min(1).max(100).optional(),
  status: z.enum(bookingIssueStatuses).optional(),
  type: z.enum(bookingIssueTypes).optional(),
  sort: z.enum([
    'created_desc',
    'created_asc',
    'updated_desc',
    'updated_asc',
    'status_asc',
    'status_desc',
  ]).default('created_desc'),
}).strict();

export const updateBookingIssueStatusSchema = z.object({
  status: z.enum(bookingIssueStatuses),
  resolutionMessage: z.string().trim().min(1).max(2000).optional(),
}).strict().refine(
  ({ status, resolutionMessage }) => (
    !closedStatuses.includes(status) || Boolean(resolutionMessage)
  ),
  {
    path: ['resolutionMessage'],
    message: 'A resolution message is required for Resolved or Dismissed issues.',
  },
).refine(
  ({ status, resolutionMessage }) => (
    closedStatuses.includes(status) || resolutionMessage === undefined
  ),
  {
    path: ['resolutionMessage'],
    message: 'A resolution message can only be provided for Resolved or Dismissed issues.',
  },
);

export const updateBookingIssueNotesSchema = z.object({
  adminNotes: z.string().trim().max(5000),
}).strict();
