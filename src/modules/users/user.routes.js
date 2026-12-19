import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import userController from './user.controller.js';
import {
  listUsersQuerySchema,
  managerStatusSchema,
  updateUserRoleSchema,
  userIdParamsSchema,
} from './user.validation.js';

export function createUserRouter({
  controller = userController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.get(
    '/',
    authenticate,
    authorize('admin'),
    validateRequest(listUsersQuerySchema, 'query'),
    controller.list,
  );
  router.get(
    '/:id',
    authenticate,
    authorize('admin'),
    validateRequest(userIdParamsSchema, 'params'),
    controller.getById,
  );
  router.patch(
    '/:id/authorize-manager',
    authenticate,
    authorize('admin'),
    validateRequest(userIdParamsSchema, 'params'),
    controller.authorizeManager,
  );
  router.patch(
    '/:id/role',
    authenticate,
    authorize('admin'),
    validateRequest(userIdParamsSchema, 'params'),
    validateRequest(updateUserRoleSchema),
    controller.updateRole,
  );
  router.patch(
    '/:id/status',
    authenticate,
    authorize('admin'),
    validateRequest(userIdParamsSchema, 'params'),
    validateRequest(managerStatusSchema),
    controller.setManagerActive,
  );

  return router;
}

export default createUserRouter();
