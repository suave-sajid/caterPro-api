import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import managerController from './manager.controller.js';
import {
  managerPaymentIdParamsSchema,
  managerPaymentListQuerySchema,
  managerPendingPaymentQuerySchema,
} from './manager-payment.validation.js';
import validateRequest from '../../middleware/validateRequest.js';
import { managerProfilePatchSchema } from './manager-profile.validation.js';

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

  router.get(
    '/profile',
    authenticate,
    authorize('catering-manager'),
    controller.getProfile,
  );
  router.patch(
    '/profile',
    authenticate,
    authorize('catering-manager'),
    validateRequest(managerProfilePatchSchema),
    controller.updateProfile,
  );

  router.get(
    '/payments/summary',
    authenticate,
    authorize('catering-manager'),
    controller.paymentSummary,
  );
  router.get(
    '/payments/pending',
    authenticate,
    authorize('catering-manager'),
    validateRequest(managerPendingPaymentQuerySchema, 'query'),
    controller.listPendingPayments,
  );
  router.get(
    '/payments/:id',
    authenticate,
    authorize('catering-manager'),
    validateRequest(managerPaymentIdParamsSchema, 'params'),
    controller.getPayment,
  );
  router.get(
    '/payments',
    authenticate,
    authorize('catering-manager'),
    validateRequest(managerPaymentListQuerySchema, 'query'),
    controller.listPayments,
  );

  return router;
}

export default createManagerRouter();
