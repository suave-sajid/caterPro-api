import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createManagerController } from '../src/modules/manager/manager.controller.js';
import { createManagerRouter } from '../src/modules/manager/manager.routes.js';

async function requestWithManagerRouter(router, action) {
  const app = express();
  app.use(express.json());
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

test('manager overview uses the authenticated ID and ignores client-supplied manager IDs', async () => {
  const managerIds = [];
  const controller = createManagerController({
    async getOverview(managerId) {
      managerIds.push(managerId);
      return { totalCateringPackages: 2 };
    },
  });
  const router = createManagerRouter({
    controller,
    authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
  });

  await requestWithManagerRouter(router, async (url) => {
    const response = await fetch(`${url}/overview?managerId=manager-2`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.deepEqual(body.data, { totalCateringPackages: 2 });
  });

  assert.deepEqual(managerIds, ['manager-1']);
});

test('manager overview rejects non-manager and unauthenticated callers', async () => {
  await requestWithManagerRouter(createManagerRouter({
    authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
  }), async (url) => {
    const response = await fetch(`${url}/overview`);
    assert.equal(response.status, 403);
  });

  await requestWithManagerRouter(createManagerRouter(), async (url) => {
    const response = await fetch(`${url}/overview`);
    assert.equal(response.status, 401);
  });
});

test('manager overview accepts the normalized cateringmanager role alias', async () => {
  const router = createManagerRouter({
    controller: createManagerController({
      async getOverview() {
        return { totalCateringPackages: 0 };
      },
    }),
    authenticate: authenticateAs({ id: 'manager-1', role: 'cateringmanager' }),
  });

  await requestWithManagerRouter(router, async (url) => {
    const response = await fetch(`${url}/overview`);
    assert.equal(response.status, 200);
  });
});

test('manager profile reads and updates use only the authenticated manager identity', async () => {
  const calls = [];
  const controller = createManagerController({
    async getProfile(managerId) {
      calls.push(['get', managerId]);
      return { id: managerId, businessName: 'Taylor Catering' };
    },
    async updateProfile(managerId, changes) {
      calls.push(['update', managerId, changes]);
      return { id: managerId, ...changes };
    },
  });
  const router = createManagerRouter({
    controller,
    authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
  });

  await requestWithManagerRouter(router, async (url) => {
    const getResponse = await fetch(`${url}/profile?managerId=manager-2`);
    assert.equal(getResponse.status, 200);
    assert.deepEqual((await getResponse.json()).data, {
      id: 'manager-1',
      businessName: 'Taylor Catering',
    });

    const patchResponse = await fetch(`${url}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Taylor Smith',
        businessName: 'Taylor Smith Catering',
        businessDescription: 'Fresh catering',
        businessContactNumber: '+880 1712345678',
        businessAddress: 'Dhaka',
        businessImage: 'https://example.com/catering.jpg',
      }),
    });
    assert.equal(patchResponse.status, 200);
    assert.deepEqual((await patchResponse.json()).data, {
      id: 'manager-1',
      name: 'Taylor Smith',
      businessName: 'Taylor Smith Catering',
      businessDescription: 'Fresh catering',
      businessContactNumber: '+880 1712345678',
      businessAddress: 'Dhaka',
      businessImage: 'https://example.com/catering.jpg',
    });

    const personalResponse = await fetch(`${url}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Taylor Smith', image: null }),
    });
    assert.equal(personalResponse.status, 200);
    assert.deepEqual((await personalResponse.json()).data, {
      id: 'manager-1',
      name: 'Taylor Smith',
      image: null,
    });
  });

  assert.deepEqual(calls, [
    ['get', 'manager-1'],
    ['update', 'manager-1', {
      name: 'Taylor Smith',
      businessName: 'Taylor Smith Catering',
      businessDescription: 'Fresh catering',
      businessContactNumber: '+880 1712345678',
      businessAddress: 'Dhaka',
      businessImage: 'https://example.com/catering.jpg',
    }],
    ['update', 'manager-1', { name: 'Taylor Smith', image: null }],
  ]);
});

test('manager profile rejects protected, cross-account, malformed, and incomplete updates', async () => {
  let updateCount = 0;
  const controller = createManagerController({
    async getProfile(managerId) {
      return { id: managerId };
    },
    async updateProfile() {
      updateCount += 1;
      return {};
    },
  });
  const router = createManagerRouter({
    controller,
    authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
  });
  const invalidBodies = [
    { email: 'new@example.com' },
    { role: 'Admin' },
    { id: 'manager-2', name: 'Taylor Smith' },
    { managerId: 'manager-2', name: 'Taylor' },
    { image: 'javascript:alert(1)' },
    { name: 'T' },
    { businessName: 'Catering', businessDescription: '', businessContactNumber: 'bad', businessAddress: 'Dhaka' },
    { businessName: 'Catering' },
  ];

  await requestWithManagerRouter(router, async (url) => {
    for (const body of invalidBodies) {
      const response = await fetch(`${url}/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
    }

  });

  assert.equal(updateCount, 0);
});

test('manager profile rejects unauthenticated and non-manager callers', async () => {
  const controller = createManagerController({
    async getProfile() {
      return {};
    },
    async updateProfile() {
      return {};
    },
  });
  await requestWithManagerRouter(createManagerRouter({
    controller,
    authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
  }), async (url) => {
    const response = await fetch(`${url}/profile`);
    assert.equal(response.status, 403);
  });

  await requestWithManagerRouter(createManagerRouter({ controller }), async (url) => {
    const response = await fetch(`${url}/profile`);
    assert.equal(response.status, 401);
  });
});
