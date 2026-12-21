import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import managerApplicationController from './manager-application.controller.js';
import {
  managerApplicationBodySchema,
  managerApplicationDecisionSchema,
  managerApplicationListQuerySchema,
  managerApplicationUserParamsSchema,
} from './manager-application.validation.js';

function recipientRole(req) {
  const role = String(req.authUser?.role || '').trim().toLowerCase();
  return [
    'catering manager',
    'catering-manager',
    'catering_manager',
    'cateringmanager',
    'manager',
  ].includes(role)
    ? 'catering-manager'
    : role;
}

export function createManagerApplicationRouter({
  controller = managerApplicationController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.use(authenticate);
  router.get(
    '/mine',
    (req, res, next) => authorize(recipientRole(req) === 'catering-manager'
      ? 'catering-manager'
      : 'customer')(req, res, next),
    controller.getMine,
  );
  router.post(
    '/',
    authorize('customer'),
    validateRequest(managerApplicationBodySchema),
    controller.submit,
  );
  router.get(
    '/admin',
    authorize('admin'),
    validateRequest(managerApplicationListQuerySchema, 'query'),
    controller.listForAdmin,
  );
  router.patch(
    '/admin/:userId',
    authorize('admin'),
    validateRequest(managerApplicationUserParamsSchema, 'params'),
    validateRequest(managerApplicationDecisionSchema),
    controller.review,
  );

  return router;
}

export default createManagerApplicationRouter();
