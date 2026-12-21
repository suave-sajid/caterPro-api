import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createNotificationController } from '../src/modules/notifications/notification.controller.js';
import { createNotificationRouter } from '../src/modules/notifications/notification.routes.js';

const notificationId = '64b64c0f9f1f1f1f1f1f2222';

async function requestWithRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/notifications', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/notifications`);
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

test('customers can list and mark only their own notifications', async () => {
  const calls = [];
  const service = Object.fromEntries([
    'listMine',
    'countUnread',
    'markAsRead',
    'markAllAsRead',
    'deleteMine',
  ].map((method) => [method, async (...args) => {
    calls.push([method, ...args]);
    return { method, args };
  }]));
  const router = createNotificationRouter({
    controller: createNotificationController(service),
    authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
  });

  await requestWithRouter(router, async (url) => {
    let response = await fetch(`${url}?page=2&limit=5`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/unread-count`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/${notificationId}/read`, { method: 'PATCH' });
    assert.equal(response.status, 200);
    response = await fetch(`${url}/read-all`, { method: 'PATCH' });
    assert.equal(response.status, 200);
    response = await fetch(`${url}/${notificationId}`, { method: 'DELETE' });
    assert.equal(response.status, 200);
  });

  assert.deepEqual(calls, [
    ['listMine', { page: 2, limit: 5 }, 'customer-1', 'customer'],
    ['countUnread', 'customer-1', 'customer'],
    ['markAsRead', notificationId, 'customer-1', 'customer'],
    ['markAllAsRead', 'customer-1', 'customer'],
    ['deleteMine', notificationId, 'customer-1', 'customer'],
  ]);
});

test('notification routes scope each role to its own recipient identity', async () => {
  const calls = [];
  const router = createNotificationRouter({
    authenticate: authenticateAs({ id: 'manager-1', role: 'manager' }),
    controller: createNotificationController({
      async listMine(query, userId, role) {
        calls.push([query, userId, role]);
        return {};
      },
    }),
  });

  await requestWithRouter(router, async (url) => {
    const response = await fetch(url);
    assert.equal(response.status, 200);
  });
  assert.deepEqual(calls, [[{ page: 1, limit: 20 }, 'manager-1', 'catering-manager']]);

  const adminCalls = [];
  const adminRouter = createNotificationRouter({
    authenticate: authenticateAs({ id: 'admin-1', role: 'admin' }),
    controller: createNotificationController({
      async listMine(query, userId, role) {
        adminCalls.push([query, userId, role]);
        return {};
      },
    }),
  });
  await requestWithRouter(adminRouter, async (url) => {
    const response = await fetch(url);
    assert.equal(response.status, 200);
  });
  assert.deepEqual(adminCalls, [[{ page: 1, limit: 20 }, 'admin-1', 'admin']]);
});

test('notification routes reject unsupported roles and invalid pagination', async () => {
  const router = createNotificationRouter({
    authenticate: authenticateAs({ id: 'user-1', role: 'guest' }),
    controller: createNotificationController({
      async listMine() {
        assert.fail('unsupported roles must not list notifications');
      },
    }),
  });

  await requestWithRouter(router, async (url) => {
    const forbidden = await fetch(url);
    assert.equal(forbidden.status, 403);
  });

  await requestWithRouter(
    createNotificationRouter({
      authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
      controller: createNotificationController({
        async listMine() {
          assert.fail('invalid pagination must not reach the controller');
        },
      }),
    }),
    async (url) => {
      const invalid = await fetch(`${url}?page=0`);
      assert.equal(invalid.status, 400);
    },
  );
});
