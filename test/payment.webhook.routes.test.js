import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createPaymentWebhookRouter } from '../src/modules/payments/payment.webhook.routes.js';

test('webhook route receives the raw JSON request body', async () => {
  let receivedBody;
  const router = createPaymentWebhookRouter({
    controller: {
      handleWebhook(req, res) {
        receivedBody = req.body;
        res.status(200).json({ received: true });
      },
    },
  });
  const app = express();
  app.use('/api/payments', router);
  app.use(express.json());
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/payments/webhook`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      },
    );

    assert.equal(response.status, 200);
    assert.equal(Buffer.isBuffer(receivedBody), true);
    assert.equal(receivedBody.toString(), '{invalid-json');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
