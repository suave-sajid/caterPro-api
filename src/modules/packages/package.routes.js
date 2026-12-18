import express from 'express';
import config from '../../config/env.js';
import {
  authenticate,
  optionalAuthenticate,
  requireRole,
} from '../../middleware/auth.js';
import validateRequest from '../../middleware/validateRequest.js';
import packageController from './package.controller.js';
import {
  createMenuItemSchema,
  createPackageSchema,
  managerPackageQuerySchema,
  menuItemParamsSchema,
  packageIdParamsSchema,
  publicPackageQuerySchema,
  updateMenuItemSchema,
  updatePackageSchema,
} from './package.validation.js';

export function createPackageRouter({
  controller = packageController,
  authenticateMiddleware = authenticate,
  optionalAuthenticateMiddleware = optionalAuthenticate,
} = {}) {
  const router = express.Router();
  const requireManager = [
    authenticateMiddleware,
    requireRole(config.jwtManagerRole),
  ];

  router.get(
    '/',
    validateRequest(publicPackageQuerySchema, 'query'),
    controller.listPublished,
  );
  router.get(
    '/mine',
    ...requireManager,
    validateRequest(managerPackageQuerySchema, 'query'),
    controller.listMine,
  );
  router.post(
    '/',
    ...requireManager,
    validateRequest(createPackageSchema),
    controller.create,
  );
  router.get(
    '/:id',
    optionalAuthenticateMiddleware,
    validateRequest(packageIdParamsSchema, 'params'),
    controller.getById,
  );
  router.post(
    '/:id/menu-items',
    ...requireManager,
    validateRequest(packageIdParamsSchema, 'params'),
    validateRequest(createMenuItemSchema),
    controller.addMenuItem,
  );
  router.patch(
    '/:id/menu-items/:menuItemId',
    ...requireManager,
    validateRequest(menuItemParamsSchema, 'params'),
    validateRequest(updateMenuItemSchema),
    controller.updateMenuItem,
  );
  router.delete(
    '/:id/menu-items/:menuItemId',
    ...requireManager,
    validateRequest(menuItemParamsSchema, 'params'),
    controller.removeMenuItem,
  );
  router.patch(
    '/:id',
    ...requireManager,
    validateRequest(packageIdParamsSchema, 'params'),
    validateRequest(updatePackageSchema),
    controller.update,
  );
  router.delete(
    '/:id',
    ...requireManager,
    validateRequest(packageIdParamsSchema, 'params'),
    controller.archive,
  );

  return router;
}

export default createPackageRouter();
