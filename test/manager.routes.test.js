import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createManagerController } from '../src/modules/manager/manager.controller.js';
import { createManagerRouter } from '../src/modules/manager/manager.routes.js';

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
