import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createCustomerRouter } from '../src/modules/customers/customer.routes.js';
import { createPaymentController } from '../src/modules/payments/payment.controller.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';
const paymentId = '64b64c0f9f1f1f1f1f1f3333';

async function requestWithCustomerRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/customers', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/customers`);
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

function createCustomerControllerStub() {
  return {
    getDashboard(_req, res) {
      res.json({ success: true });
    },
    getProfile(_req, res) {
      res.json({ success: true });
    },
    updateProfile(_req, res) {
      res.json({ success: true });
    },
    updateProfileImage(_req, res) {
      res.json({ success: true });
    },
  };
}

test('versioned customer payment routes use the authenticated customer and validate input', async () => {
  const calls = [];
  const paymentsController = createPaymentController({
    async createCheckoutSession(...args) {
      calls.push(['checkout', ...args]);
      return { checkoutUrl: 'https://checkout.stripe.test/session' };
    },
    async listCustomerPayments(...args) {
      calls.push(['list', ...args]);
      return { items: [], pagination: { totalCount: 0 } };
    },
    async getCustomerPayment(...args) {
      calls.push(['details', ...args]);
      return { paymentId: args[0] };
    },
    async getBookingPaymentStatus(...args) {
      calls.push(['bookingStatus', ...args]);
      return { bookingId: args[0], eligibleForPayment: true };
    },
  });
  const router = createCustomerRouter({
    controller: createCustomerControllerStub(),
    paymentsController,
    authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
  });

  await requestWithCustomerRouter(router, async (url) => {
    let response = await fetch(`${url}/payments/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId }),
    });
    assert.equal(response.status, 201);
    assert.equal(
      (await response.json()).data.checkoutUrl,
      'https://checkout.stripe.test/session',
    );

    response = await fetch(
      `${url}/payments?page=2&limit=5&status=paid&paymentDateFrom=2026-01-01`,
    );
    assert.equal(response.status, 200);
    const listQuery = calls.find(([name]) => name === 'list')[1];
    assert.equal(listQuery.page, 2);
    assert.equal(listQuery.status, 'paid');
    assert.ok(listQuery.paymentDateFrom instanceof Date);

    response = await fetch(`${url}/payments/${paymentId}`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/bookings/${bookingId}/payment`);
    assert.equal(response.status, 200);
    assert.deepEqual(calls, [
      ['checkout', bookingId, 'customer-1'],
      ['list', listQuery, 'customer-1'],
      ['details', paymentId, 'customer-1'],
      ['bookingStatus', bookingId, 'customer-1'],
    ]);

    response = await fetch(`${url}/payments/not-an-id`);
    assert.equal(response.status, 400);
    response = await fetch(`${url}/payments?managerId=manager-2`);
    assert.equal(response.status, 400);
  });
});

test('managers and unauthenticated callers cannot access customer payment APIs', async () => {
  const router = createCustomerRouter({
    controller: createCustomerControllerStub(),
    authenticate: authenticateAs({ id: 'manager-1', role: 'catering-manager' }),
  });
  await requestWithCustomerRouter(router, async (url) => {
    assert.equal((await fetch(`${url}/payments`)).status, 403);
    assert.equal((await fetch(`${url}/payments/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId }),
    })).status, 403);
  });

  await requestWithCustomerRouter(createCustomerRouter({
    controller: createCustomerControllerStub(),
  }), async (url) => {
    assert.equal((await fetch(`${url}/payments`)).status, 401);
  });
});
