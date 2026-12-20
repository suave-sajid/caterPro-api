import express from 'express';
import paymentController from './payment.controller.js';

export function createPaymentWebhookRouter({ controller = paymentController } = {}) {
  const router = express.Router();

  router.post(
    '/webhook',
    express.raw({ type: 'application/json', limit: '1mb' }),
    controller.handleWebhook,
  );

  return router;
}

export default createPaymentWebhookRouter();
