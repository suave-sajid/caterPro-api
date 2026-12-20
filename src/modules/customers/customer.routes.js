import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import customerController from './customer.controller.js';
import {
  updateCustomerImageSchema,
  updateCustomerProfileSchema,
} from './customer.validation.js';
import paymentController from '../payments/payment.controller.js';
import {
  checkoutSchema,
  customerBookingPaymentParamsSchema,
  customerPaymentIdParamsSchema,
  customerPaymentListQuerySchema,
} from '../payments/payment.validation.js';

export function createCustomerRouter({
  controller = customerController,
  paymentsController = paymentController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.use(authenticate, authorize('customer'));
  router.post(
    '/payments/checkout',
    validateRequest(checkoutSchema),
    paymentsController.createCheckoutSession,
  );
  router.get(
    '/payments',
    validateRequest(customerPaymentListQuerySchema, 'query'),
    paymentsController.listCustomerPayments,
  );
  router.get(
    '/payments/:id',
    validateRequest(customerPaymentIdParamsSchema, 'params'),
    paymentsController.getCustomerPayment,
  );
  router.get(
    '/bookings/:id/payment',
    validateRequest(customerBookingPaymentParamsSchema, 'params'),
    paymentsController.getBookingPaymentStatus,
  );

  router.get('/dashboard', controller.getDashboard);
  router.get('/profile', controller.getProfile);
  router.patch(
    '/profile',
    validateRequest(updateCustomerProfileSchema),
    controller.updateProfile,
  );
  router.patch(
    '/profile/image',
    validateRequest(updateCustomerImageSchema),
    controller.updateProfileImage,
  );

  return router;
}

export default createCustomerRouter();
