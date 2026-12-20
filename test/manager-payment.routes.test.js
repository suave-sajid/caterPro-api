import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createManagerController } from '../src/modules/manager/manager.controller.js';
import { createManagerRouter } from '../src/modules/manager/manager.routes.js';

const paymentId = '64b64c0f9f1f1f1f1f1f2222';

async function requestWithManagerRouter(router, action) {
  const app = express();
  app.use('/api/v1/manager', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/manager`);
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

test('manager payment endpoints use authenticated identity and validate query and IDs', async () => {
  const calls = [];
  const controller = createManagerController({
    async getOverview() {
      return {};
    },
    async listPayments(query, managerId) {
      calls.push(['listPayments', query, managerId]);
      return { items: [], pagination: { totalCount: 0 } };
    },
    async getPaymentSummary(managerId) {
      calls.push(['getPaymentSummary', managerId]);
      return { totalReceivedRevenue: 0 };
    },
    async listPendingPayments(query, managerId) {
      calls.push(['listPendingPayments', query, managerId]);
      return { items: [], pagination: { totalCount: 0 } };
    },
    async getPayment(id, managerId) {
      calls.push(['getPayment', id, managerId]);
      return { paymentId: id };
    },
  });
  const router = createManagerRouter({
    controller,
    authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
  });

  await requestWithManagerRouter(router, async (url) => {
    const listResponse = await fetch(
      `${url}/payments?page=2&limit=5&status=paid&paymentDateFrom=2026-01-01&paymentDateTo=2026-01-31`,
    );
    assert.equal(listResponse.status, 200);
    const listCall = calls.find(([name]) => name === 'listPayments');
    assert.equal(listCall[1].page, 2);
    assert.equal(listCall[1].status, 'paid');
    assert.ok(listCall[1].paymentDateFrom instanceof Date);
    assert.equal(listCall[2], 'manager-1');

    assert.equal((await fetch(`${url}/payments/summary`)).status, 200);
    const pendingResponse = await fetch(`${url}/payments/pending?page=3&limit=7`);
    assert.equal(pendingResponse.status, 200);
    assert.deepEqual(calls.find(([name]) => name === 'listPendingPayments')[1], {
      page: 3,
      limit: 7,
    });

    const detailsResponse = await fetch(`${url}/payments/${paymentId}`);
    assert.equal(detailsResponse.status, 200);
    assert.deepEqual(calls.find(([name]) => name === 'getPayment'), [
      'getPayment',
      paymentId,
      'manager-1',
    ]);

    const manualUpdateResponse = await fetch(`${url}/payments/${paymentId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'paid' }),
    });
    assert.equal(manualUpdateResponse.status, 404);

    assert.equal((await fetch(`${url}/payments?managerId=manager-2`)).status, 400);
    assert.equal((await fetch(`${url}/payments/not-an-id`)).status, 400);
    assert.equal((await fetch(
      `${url}/payments?paymentDateFrom=2026-02-01&paymentDateTo=2026-01-01`,
    )).status, 400);
  });
});

test('customers and unauthenticated callers cannot access manager payment routes', async () => {
  const controller = createManagerController({
    async getOverview() {
      return {};
    },
  });

  await requestWithManagerRouter(createManagerRouter({
    controller,
    authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
  }), async (url) => {
    assert.equal((await fetch(`${url}/payments`)).status, 403);
    assert.equal((await fetch(`${url}/payments/summary`)).status, 403);
    assert.equal((await fetch(`${url}/payments/pending`)).status, 403);
    assert.equal((await fetch(`${url}/payments/${paymentId}`)).status, 403);
  });

  await requestWithManagerRouter(createManagerRouter({ controller }), async (url) => {
    assert.equal((await fetch(`${url}/payments`)).status, 401);
  });
});
