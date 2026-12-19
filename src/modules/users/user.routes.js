import express from 'express';
import authenticateSession, { requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import userController from './user.controller.js';
import { listUsersQuerySchema } from './user.validation.js';

export function createUserRouter({
  controller = userController,
  authenticate = authenticateSession,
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

  return router;
}

export default createUserRouter();
