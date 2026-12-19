import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import notificationService from './notification.service.js';

export function createNotificationController(service = notificationService) {
  return {
    listMine: asyncHandler(async (req, res) => {
      const result = await service.listMine(req.validatedQuery, req.authUser.id);
      res.status(200).json(success('Notifications retrieved.', result));
    }),

    markAsRead: asyncHandler(async (req, res) => {
      const notification = await service.markAsRead(req.params.id, req.authUser.id);
      res.status(200).json(success('Notification marked as read.', notification));
    }),

    markAllAsRead: asyncHandler(async (req, res) => {
      const result = await service.markAllAsRead(req.authUser.id);
      res.status(200).json(success('Notifications marked as read.', result));
    }),
  };
}

export default createNotificationController();
