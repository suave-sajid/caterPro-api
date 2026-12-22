import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createAdminController } from '../src/modules/admin/admin.controller.js';
import { createAdminRouter } from '../src/modules/admin/admin.routes.js';

const transactionId = '64b64c0f9f1f1f1f1f1f2222';

async function requestWithAdminRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/admin', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/admin`);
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

test('admin overview, dashboard, analytics, transactions, and awaiting-payment endpoints are available', async () => {
  const calls = [];
  const service = Object.fromEntries([
    'getDashboardSummary',
    'getOverview',
    'getAnalytics',
    'listCategories',
    'listTransactions',
    'getTransactionSummary',
    'getTransaction',
    'requestRefund',
    'listAwaitingPayment',
    'listCustomers',
    'getCustomerDetails',
  ].map((method) => [method, async (...args) => {
    calls.push([method, ...args]);
    return { method, args };
  }]));
  const router = createAdminRouter({
    controller: createAdminController(service),
    authenticate: authenticateAs({ id: 'admin-1', role: 'Admin' }),
  });

  await requestWithAdminRouter(router, async (url) => {
    let response = await fetch(`${url}/dashboard`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/overview`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/analytics`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/categories`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/customers?page=2&limit=5&search=taylor&status=active`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/customers/customer-1?page=3&limit=7`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/transactions?page=2&limit=5&paymentStatus=paid&search=Taylor`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/transactions/summary`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.method, 'getTransactionSummary');
    response = await fetch(`${url}/transactions?paymentStatus=failed`);
    assert.equal(response.status, 400);
    response = await fetch(`${url}/transactions/awaiting-payment?page=3&limit=7`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/transactions/${transactionId}`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.method, 'getTransaction');
    response = await fetch(`${url}/transactions/${transactionId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'requested_by_customer' }),
    });
    assert.equal(response.status, 202);
    assert.equal((await response.json()).data.method, 'requestRefund');
    response = await fetch(`${url}/transactions/${transactionId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'not-a-stripe-reason' }),
    });
    assert.equal(response.status, 400);
  });

  assert.deepEqual(calls.map(([method]) => method), [
    'getDashboardSummary',
    'getOverview',
    'getAnalytics',
    'listCategories',
    'listCustomers',
    'getCustomerDetails',
    'listTransactions',
    'getTransactionSummary',
    'listAwaitingPayment',
    'getTransaction',
    'requestRefund',
  ]);
  assert.deepEqual(calls[3], ['listCategories']);
  assert.deepEqual(calls[4][1], {
    page: 2,
    limit: 5,
    search: 'taylor',
    status: 'active',
  });
  assert.deepEqual(calls[5].slice(1), ['customer-1', { page: 3, limit: 7 }]);
  assert.deepEqual(calls[6][1], {
    page: 2,
    limit: 5,
    paymentStatus: 'paid',
    search: 'Taylor',
  });
  assert.deepEqual(calls[7], ['getTransactionSummary']);
  assert.deepEqual(calls[8][1], { page: 3, limit: 7 });
  assert.equal(calls[9][1], transactionId);
  assert.deepEqual(calls[10], [
    'requestRefund',
    transactionId,
    'requested_by_customer',
    'admin-1',
  ]);
});

test('admin endpoints reject non-admin and unauthenticated callers', async () => {
  await requestWithAdminRouter(createAdminRouter({
    authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
  }), async (url) => {
    const response = await fetch(`${url}/dashboard`);
    assert.equal(response.status, 403);
    const overviewResponse = await fetch(`${url}/overview`);
    assert.equal(overviewResponse.status, 403);
    const customersResponse = await fetch(`${url}/customers`);
    assert.equal(customersResponse.status, 403);
    const categoriesResponse = await fetch(`${url}/categories`);
    assert.equal(categoriesResponse.status, 403);
    const transactionsResponse = await fetch(`${url}/transactions`);
    assert.equal(transactionsResponse.status, 403);
    const transactionSummaryResponse = await fetch(`${url}/transactions/summary`);
    assert.equal(transactionSummaryResponse.status, 403);
    const refundResponse = await fetch(`${url}/transactions/${transactionId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'duplicate' }),
    });
    assert.equal(refundResponse.status, 403);
  });

  await requestWithAdminRouter(createAdminRouter(), async (url) => {
    const response = await fetch(`${url}/dashboard`);
    assert.equal(response.status, 401);
    const overviewResponse = await fetch(`${url}/overview`);
    assert.equal(overviewResponse.status, 401);
    const customersResponse = await fetch(`${url}/customers`);
    assert.equal(customersResponse.status, 401);
    const categoriesResponse = await fetch(`${url}/categories`);
    assert.equal(categoriesResponse.status, 401);
    const transactionsResponse = await fetch(`${url}/transactions`);
    assert.equal(transactionsResponse.status, 401);
    const transactionSummaryResponse = await fetch(`${url}/transactions/summary`);
    assert.equal(transactionSummaryResponse.status, 401);
    const refundResponse = await fetch(`${url}/transactions/${transactionId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'duplicate' }),
    });
    assert.equal(refundResponse.status, 401);
  });

  await requestWithAdminRouter(createAdminRouter({
    authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
  }), async (url) => {
    const response = await fetch(`${url}/transactions/${transactionId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'requested_by_customer' }),
    });
    assert.equal(response.status, 403);
  });
});
