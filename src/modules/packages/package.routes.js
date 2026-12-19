import express from 'express';
import authenticateSession, {
  createJwtAuthenticate,
  requireRole,
} from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import packageController from './package.controller.js';
import {
  adminPackageQuerySchema,
  createMenuItemSchema,
  createPackageSchema,
  managerPackageQuerySchema,
  menuItemParamsSchema,
  packageVisibilitySchema,
  packageIdParamsSchema,
  publicPackageQuerySchema,
  updateMenuItemSchema,
  updatePackageSchema,
} from './package.validation.js';

export function createPackageRouter({
  controller = packageController,
  authenticate = authenticateSession,
  authenticateAdmin = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.get(
    '/',
    validateRequest(publicPackageQuerySchema, 'query'),
    controller.listPublished,
  );
  router.get(
    '/mine',
    authenticate,
    authorize('catering-manager'),
    validateRequest(managerPackageQuerySchema, 'query'),
    controller.listMine,
  );
  router.get(
    '/admin',
    authenticateAdmin,
    authorize('admin'),
    validateRequest(adminPackageQuerySchema, 'query'),
    controller.listAll,
  );
  router.get(
    '/admin/:id',
    authenticateAdmin,
    authorize('admin'),
    validateRequest(packageIdParamsSchema, 'params'),
    controller.getAdminById,
  );
  router.patch(
    '/admin/:id/visibility',
    authenticateAdmin,
    authorize('admin'),
    validateRequest(packageIdParamsSchema, 'params'),
    validateRequest(packageVisibilitySchema),
    controller.updateVisibility,
  );
  router.patch(
    '/admin/:id',
    authenticateAdmin,
    authorize('admin'),
    validateRequest(packageIdParamsSchema, 'params'),
    validateRequest(updatePackageSchema),
    controller.adminUpdate,
  );
  router.delete(
    '/admin/:id',
    authenticateAdmin,
    authorize('admin'),
    validateRequest(packageIdParamsSchema, 'params'),
    controller.adminArchive,
  );
  router.post(
    '/',
    authenticate,
    authorize('catering-manager'),
    validateRequest(createPackageSchema),
    controller.create,
  );
  router.get(
    '/:id',
    validateRequest(packageIdParamsSchema, 'params'),
    controller.getById,
  );
  router.post(
    '/:id/menu-items',
    authenticate,
    authorize('catering-manager'),
    validateRequest(packageIdParamsSchema, 'params'),
    validateRequest(createMenuItemSchema),
    controller.addMenuItem,
  );
  router.patch(
    '/:id/menu-items/:menuItemId',
    authenticate,
    authorize('catering-manager'),
    validateRequest(menuItemParamsSchema, 'params'),
    validateRequest(updateMenuItemSchema),
    controller.updateMenuItem,
  );
  router.delete(
    '/:id/menu-items/:menuItemId',
    authenticate,
    authorize('catering-manager'),
    validateRequest(menuItemParamsSchema, 'params'),
    controller.removeMenuItem,
  );
  router.patch(
    '/:id',
    authenticate,
    authorize('catering-manager'),
    validateRequest(packageIdParamsSchema, 'params'),
    validateRequest(updatePackageSchema),
    controller.update,
  );
  router.delete(
    '/:id',
    authenticate,
    authorize('catering-manager'),
    validateRequest(packageIdParamsSchema, 'params'),
    controller.archive,
  );

  return router;
}

export default createPackageRouter();
