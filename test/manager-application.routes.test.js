import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createManagerApplicationController } from '../src/modules/manager-applications/manager-application.controller.js';
import { createManagerApplicationRouter } from '../src/modules/manager-applications/manager-application.routes.js';

async function requestWithRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/manager-applications', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/manager-applications`);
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

const applicationBody = {
  businessName: 'Maple Catering',
  businessDescription: 'Seasonal event catering.',
  businessContactNumber: '+880 1712 345678',
  businessAddress: 'Dhaka, Bangladesh',
};

test('customers can submit only for their own account; extra identity fields are rejected', async () => {
  const calls = [];
  const router = createManagerApplicationRouter({
    authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
    controller: createManagerApplicationController({
      async submit(userId, body) {
        calls.push([userId, body]);
        return { userId, status: 'pending' };
      },
    }),
  });

  await requestWithRouter(router, async (url) => {
    const accepted = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(applicationBody),
    });
    assert.equal(accepted.status, 201);

    const rejected = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...applicationBody, userId: 'another-user' }),
    });
    assert.equal(rejected.status, 400);
  });
  assert.deepEqual(calls, [['customer-1', applicationBody]]);
});

test('only admins can review manager applications', async () => {
  const calls = [];
  const router = createManagerApplicationRouter({
    authenticate: authenticateAs({ id: 'admin-1', role: 'admin' }),
    controller: createManagerApplicationController({
      async listForAdmin(query) {
        calls.push(['list', query]);
        return { items: [], pagination: { totalCount: 0, currentPage: 1, totalPages: 0, pageSize: 20 } };
      },
      async review(userId, decision, reviewerId) {
        calls.push(['review', userId, decision, reviewerId]);
        return { userId, status: decision };
      },
    }),
  });

  await requestWithRouter(router, async (url) => {
    const listed = await fetch(`${url}/admin?page=2&limit=5`);
    assert.equal(listed.status, 200);

    const response = await fetch(`${url}/admin/customer-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved' }),
    });
    assert.equal(response.status, 200);
  });
  assert.deepEqual(calls, [
    ['list', { page: 2, limit: 5 }],
    ['review', 'customer-1', 'approved', 'admin-1'],
  ]);

  const customerRouter = createManagerApplicationRouter({
    authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
    controller: createManagerApplicationController({
      async review() {
        assert.fail('customers must not review applications');
      },
    }),
  });
  await requestWithRouter(customerRouter, async (url) => {
    const response = await fetch(`${url}/admin/customer-2`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved' }),
    });
    assert.equal(response.status, 403);
  });
});
