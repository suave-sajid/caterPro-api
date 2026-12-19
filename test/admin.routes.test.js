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
    'listTransactions',
    'getTransaction',
    'listAwaitingPayment',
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
    response = await fetch(`${url}/transactions?page=2&limit=5&paymentStatus=paid`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/transactions/awaiting-payment?page=3&limit=7`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/transactions/${transactionId}`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.method, 'getTransaction');
  });

  assert.deepEqual(calls.map(([method]) => method), [
    'getDashboardSummary',
    'getOverview',
    'getAnalytics',
    'listTransactions',
    'listAwaitingPayment',
    'getTransaction',
  ]);
  assert.deepEqual(calls[3][1], { page: 2, limit: 5, paymentStatus: 'paid' });
  assert.deepEqual(calls[4][1], { page: 3, limit: 7 });
  assert.equal(calls[5][1], transactionId);
});

test('admin endpoints reject non-admin and unauthenticated callers', async () => {
  await requestWithAdminRouter(createAdminRouter({
    authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
  }), async (url) => {
    const response = await fetch(`${url}/dashboard`);
    assert.equal(response.status, 403);
    const overviewResponse = await fetch(`${url}/overview`);
    assert.equal(overviewResponse.status, 403);
  });

  await requestWithAdminRouter(createAdminRouter(), async (url) => {
    const response = await fetch(`${url}/dashboard`);
    assert.equal(response.status, 401);
    const overviewResponse = await fetch(`${url}/overview`);
    assert.equal(overviewResponse.status, 401);
  });
});
