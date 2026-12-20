import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import paymentController from './payment.controller.js';
import { checkoutSchema } from './payment.validation.js';

export function createPaymentRouter({
  controller = paymentController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.post(
    '/checkout',
    authenticate,
    authorize('customer'),
    validateRequest(checkoutSchema),
    controller.createCheckoutSession,
  );

  return router;
}

export default createPaymentRouter();
