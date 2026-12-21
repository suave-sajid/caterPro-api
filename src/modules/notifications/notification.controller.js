import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import notificationService from './notification.service.js';

function recipientRoleFor(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  return [
    'catering manager',
    'catering-manager',
    'catering_manager',
    'cateringmanager',
    'manager',
  ].includes(role)
    ? 'catering-manager'
    : role === 'admin'
      ? 'admin'
      : 'customer';
}

export function createNotificationController(service = notificationService) {
  return {
    listMine: asyncHandler(async (req, res) => {
      const result = await service.listMine(
        req.validatedQuery,
        req.authUser.id,
        recipientRoleFor(req.authUser),
      );
      res.status(200).json(success('Notifications retrieved.', result));
    }),

    unreadCount: asyncHandler(async (req, res) => {
      const unreadCount = await service.countUnread(
        req.authUser.id,
        recipientRoleFor(req.authUser),
      );
      res.status(200).json(success('Unread notification count retrieved.', { unreadCount }));
    }),

    markAsRead: asyncHandler(async (req, res) => {
      const notification = await service.markAsRead(
        req.params.id,
        req.authUser.id,
        recipientRoleFor(req.authUser),
      );
      res.status(200).json(success('Notification marked as read.', notification));
    }),

    markAllAsRead: asyncHandler(async (req, res) => {
      const result = await service.markAllAsRead(
        req.authUser.id,
        recipientRoleFor(req.authUser),
      );
      res.status(200).json(success('Notifications marked as read.', result));
    }),

    deleteMine: asyncHandler(async (req, res) => {
      const result = await service.deleteMine(
        req.params.id,
        req.authUser.id,
        recipientRoleFor(req.authUser),
      );
      res.status(200).json(success('Notification deleted.', result));
    }),
  };
}

export default createNotificationController();
