import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import adminController from './admin.controller.js';
import {
  awaitingPaymentQuerySchema,
  customerBookingHistoryQuerySchema,
  customerIdParamsSchema,
  customerListQuerySchema,
  refundRequestSchema,
  transactionIdParamsSchema,
  transactionListQuerySchema,
} from './admin.validation.js';

export function createAdminRouter({
  controller = adminController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();
  const adminOnly = [authenticate, authorize('admin')];

  router.get('/dashboard', ...adminOnly, controller.dashboardSummary);
  router.get('/overview', ...adminOnly, controller.overview);
  router.get('/analytics', ...adminOnly, controller.analytics);
  router.get('/categories', ...adminOnly, controller.listCategories);
  router.get(
    '/customers',
    ...adminOnly,
    validateRequest(customerListQuerySchema, 'query'),
    controller.listCustomers,
  );
  router.get(
    '/customers/:id',
    ...adminOnly,
    validateRequest(customerIdParamsSchema, 'params'),
    validateRequest(customerBookingHistoryQuerySchema, 'query'),
    controller.getCustomerDetails,
  );
  router.get(
    '/transactions/awaiting-payment',
    ...adminOnly,
    validateRequest(awaitingPaymentQuerySchema, 'query'),
    controller.listAwaitingPayment,
  );
  router.get('/transactions/summary', ...adminOnly, controller.transactionSummary);
  router.get(
    '/transactions',
    ...adminOnly,
    validateRequest(transactionListQuerySchema, 'query'),
    controller.listTransactions,
  );
  router.get(
    '/transactions/:id',
    ...adminOnly,
    validateRequest(transactionIdParamsSchema, 'params'),
    controller.getTransaction,
  );
  router.post(
    '/transactions/:id/refund',
    ...adminOnly,
    validateRequest(transactionIdParamsSchema, 'params'),
    validateRequest(refundRequestSchema),
    controller.requestRefund,
  );

  return router;
}

export default createAdminRouter();
