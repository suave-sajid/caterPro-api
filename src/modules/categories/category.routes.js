import express from 'express';
import authenticateSession, { requireRole } from '../../middleware/authenticate.js';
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
  authenticate = authenticateSession,
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.get('/', controller.list);
  router.get(
    '/:id',
    validateRequest(categoryIdParamsSchema, 'params'),
    controller.getById,
  );
  router.post(
    '/',
    authenticate,
    authorize('admin'),
    validateRequest(createCategorySchema),
    controller.create,
  );
  router.patch(
    '/:id/status',
    authenticate,
    authorize('admin'),
    validateRequest(categoryIdParamsSchema, 'params'),
    validateRequest(categoryStatusSchema),
    controller.setActive,
  );
  router.patch(
    '/:id',
    authenticate,
    authorize('admin'),
    validateRequest(categoryIdParamsSchema, 'params'),
    validateRequest(updateCategorySchema),
    controller.update,
  );
  router.delete(
    '/:id',
    authenticate,
    authorize('admin'),
    validateRequest(categoryIdParamsSchema, 'params'),
    controller.delete,
  );

  return router;
}

export default createCategoryRouter();
