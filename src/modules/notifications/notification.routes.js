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

  function authorizeRecipient(req, res, next) {
    const role = String(req.authUser?.role || '').trim().toLowerCase();
    const isManager = [
      'catering manager',
      'catering-manager',
      'catering_manager',
      'cateringmanager',
      'manager',
    ].includes(role);
    const requiredRole = role === 'admin'
      ? 'admin'
      : isManager
        ? 'catering-manager'
        : 'customer';
    return authorize(requiredRole)(req, res, next);
  }

  router.use(authenticate, authorizeRecipient);
  router.get(
    '/',
    validateRequest(notificationListQuerySchema, 'query'),
    controller.listMine,
  );
  router.get('/unread-count', controller.unreadCount);
  router.patch('/read-all', controller.markAllAsRead);
  router.patch(
    '/:id/read',
    validateRequest(notificationIdParamsSchema, 'params'),
    controller.markAsRead,
  );
  router.delete(
    '/:id',
    validateRequest(notificationIdParamsSchema, 'params'),
    controller.deleteMine,
  );

  return router;
}

export default createNotificationRouter();
