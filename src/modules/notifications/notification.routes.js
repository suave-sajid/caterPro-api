import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import notificationController from './notification.controller.js';
import {
  notificationIdParamsSchema,
  notificationListQuerySchema,
} from './notification.validation.js';

export function createNotificationRouter({
  controller = notificationController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.use(authenticate, authorize('customer'));
  router.get(
    '/',
    validateRequest(notificationListQuerySchema, 'query'),
    controller.listMine,
  );
  router.patch('/read-all', controller.markAllAsRead);
  router.patch(
    '/:id/read',
    validateRequest(notificationIdParamsSchema, 'params'),
    controller.markAsRead,
  );

  return router;
}

export default createNotificationRouter();
