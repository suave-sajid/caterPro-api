import express from 'express';
import config from '../../config/env.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import validateRequest from '../../middleware/validateRequest.js';
import categoryController from './category.controller.js';
import {
  categoryIdParamsSchema,
  categoryStatusSchema,
  createCategorySchema,
  updateCategorySchema,
} from './category.validation.js';

export function createCategoryRouter({
  controller = categoryController,
  authenticateMiddleware = authenticate,
} = {}) {
  const router = express.Router();
  const requireAdmin = [
    authenticateMiddleware,
    requireRole(config.jwtAdminRole),
  ];

  router.get('/', controller.list);
  router.get(
    '/:id',
    validateRequest(categoryIdParamsSchema, 'params'),
    controller.getById,
  );
  router.post(
    '/',
    ...requireAdmin,
    validateRequest(createCategorySchema),
    controller.create,
  );
  router.patch(
    '/:id/status',
    ...requireAdmin,
    validateRequest(categoryIdParamsSchema, 'params'),
    validateRequest(categoryStatusSchema),
    controller.setActive,
  );
  router.patch(
    '/:id',
    ...requireAdmin,
    validateRequest(categoryIdParamsSchema, 'params'),
    validateRequest(updateCategorySchema),
    controller.update,
  );
  router.delete(
    '/:id',
    ...requireAdmin,
    validateRequest(categoryIdParamsSchema, 'params'),
    controller.delete,
  );

  return router;
}

export default createCategoryRouter();
