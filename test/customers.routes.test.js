import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createCustomerController } from '../src/modules/customers/customer.controller.js';
import { createCustomerRouter } from '../src/modules/customers/customer.routes.js';

const userId = 'customer-1';

async function requestWithRouter(router, action) {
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

test('customer dashboard and profile routes use the authenticated customer identity', async () => {
  const calls = [];
  const service = Object.fromEntries([
    'getDashboard',
    'getProfile',
    'updateProfile',
    'updateProfileImage',
  ].map((method) => [method, async (...args) => {
    calls.push([method, ...args]);
    return { method, args };
  }]));
  const router = createCustomerRouter({
    controller: createCustomerController(service),
    authenticate: authenticateAs({ id: userId, role: 'Customer' }),
  });

  await requestWithRouter(router, async (url) => {
    let response = await fetch(`${url}/dashboard`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/profile`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Taylor Example',
        phoneNumber: '+1 555 0100',
        address: '12 Main Street',
      }),
    });
    assert.equal(response.status, 200);
    response = await fetch(`${url}/profile/image`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: 'https://images.example.com/customer.png' }),
    });
    assert.equal(response.status, 200);
  });

  assert.deepEqual(calls.map(([method]) => method), [
    'getDashboard',
    'getProfile',
    'updateProfile',
    'updateProfileImage',
  ]);
  assert.ok(calls.every(([, id]) => id === userId));
  assert.deepEqual(calls[2][2], {
    name: 'Taylor Example',
    phoneNumber: '+1 555 0100',
    address: '12 Main Street',
  });
  assert.equal(calls[3][2], 'https://images.example.com/customer.png');
});

test('customer profile rejects protected fields and invalid images', async () => {
  const router = createCustomerRouter({
    authenticate: authenticateAs({ id: userId, role: 'customer' }),
    controller: createCustomerController({
      async updateProfile() {
        assert.fail('protected profile payload must not reach the controller');
      },
      async updateProfileImage() {
        assert.fail('invalid image must not reach the controller');
      },
    }),
  });

  await requestWithRouter(router, async (url) => {
    for (const body of [
      { role: 'Admin' },
      { email: 'other@example.com' },
      {},
    ]) {
      const response = await fetch(`${url}/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
    }

    const invalidImage = await fetch(`${url}/profile/image`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: 'javascript:alert(1)' }),
    });
    assert.equal(invalidImage.status, 400);
  });
});

test('non-customers cannot access customer profile routes', async () => {
  await requestWithRouter(
    createCustomerRouter({
      authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
      controller: createCustomerController({
        async getDashboard() {
          assert.fail('a manager must not access the customer dashboard');
        },
      }),
    }),
    async (url) => {
      const response = await fetch(`${url}/dashboard`);
      assert.equal(response.status, 403);
    },
  );
});
