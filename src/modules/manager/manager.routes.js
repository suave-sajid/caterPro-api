import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import managerController from './manager.controller.js';

export function createManagerRouter({
  controller = managerController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.get(
    '/overview',
    authenticate,
    authorize('catering-manager'),
    controller.overview,
  );

  return router;
}

export default createManagerRouter();
