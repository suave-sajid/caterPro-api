import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createPaymentController } from '../src/modules/payments/payment.controller.js';
import { createPaymentRouter } from '../src/modules/payments/payment.routes.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';

async function requestWithRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/payments', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/payments`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function authenticateAs(user) {
  return (req, _res, next) => {
    req.authUser = user;
    next();
  };
}

test('checkout is customer-only, accepts only bookingId, and returns the checkout URL', async () => {
  const calls = [];
  const controller = createPaymentController({
    async createCheckoutSession(...args) {
      calls.push(args);
      return { checkoutUrl: 'https://checkout.stripe.test/session' };
    },
  });

  await requestWithRouter(
    createPaymentRouter({
      controller,
      authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
    }),
    async (url) => {
      let response = await fetch(`${url}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId }),
      });
      assert.equal(response.status, 201);
      assert.equal(
        (await response.json()).data.checkoutUrl,
        'https://checkout.stripe.test/session',
      );

      for (const body of [
        { bookingId, amount: 1 },
        { bookingId: 'invalid' },
      ]) {
        response = await fetch(`${url}/checkout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
      }
    },
  );
  assert.deepEqual(calls, [[bookingId, 'customer-1']]);

  await requestWithRouter(
    createPaymentRouter({
      controller,
      authenticate: authenticateAs({ id: 'manager-1', role: 'catering-manager' }),
    }),
    async (url) => {
      const response = await fetch(`${url}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId }),
      });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error.code, 'FORBIDDEN');
    },
  );
});
