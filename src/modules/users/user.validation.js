import { z } from 'zod';

export const userIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
}).strict();

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
  role: z.enum(['customer', 'catering-manager']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
}).strict();

export const updateUserRoleSchema = z.object({
  role: z.enum(['Customer', 'Catering Manager', 'Admin']),
}).strict();

export const managerStatusSchema = z.object({
  active: z.boolean(),
}).strict();
