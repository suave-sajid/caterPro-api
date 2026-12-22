import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createUserController } from '../src/modules/users/user.controller.js';
import { createUserRouter } from '../src/modules/users/user.routes.js';
import { createUserService } from '../src/modules/users/user.service.js';

async function requestWithUserRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/users', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/users`);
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

test('admin can list paginated basic user details without sensitive fields', async () => {
  let receivedQuery;
  const service = createUserService({
    async list(query) {
      receivedQuery = query;
      return {
        items: [
          {
            _id: 'user-1',
            name: 'Taylor Example',
            email: 'taylor@example.com',
            image: 'https://example.com/avatar.png',
            role: 'Customer',
            banned: true,
            createdAt: new Date('2026-01-02T00:00:00.000Z'),
            password: 'must-not-be-returned',
          },
        ],
        pagination: {
          totalCount: 1,
          currentPage: query.page,
          totalPages: 1,
          pageSize: query.limit,
        },
      };
    },
  });

  await requestWithUserRouter(
    createUserRouter({
      controller: createUserController(service),
      authenticate: authenticateAs({ id: 'admin-1', role: 'admin' }),
    }),
    async (url) => {
      const response = await fetch(`${url}?page=2&limit=5`);
      assert.equal(response.status, 200);
      assert.deepEqual(receivedQuery, { page: 2, limit: 5 });

      const result = (await response.json()).data;
      assert.deepEqual(Object.keys(result.items[0]), [
        'id',
        'name',
        'email',
        'image',
        'role',
        'banned',
        'active',
        'createdAt',
      ]);
      assert.equal(result.items[0].id, 'user-1');
      assert.equal(result.items[0].name, 'Taylor Example');
      assert.equal(result.items[0].image, 'https://example.com/avatar.png');
      assert.equal(result.items[0].banned, true);
      assert.equal(result.items[0].active, false);
      assert.equal(result.items[0].password, undefined);
      assert.equal(result.pagination.pageSize, 5);
    },
  );
});

test('admin user routes list, view, authorize, change roles, and toggle manager accounts', async () => {
  const calls = [];
  const service = {
    async list(query) {
      calls.push(['list', query]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async getById(id) {
      calls.push(['getById', id]);
      return { id };
    },
    async authorizeManager(id) {
      calls.push(['authorizeManager', id]);
      return { id, role: 'Catering Manager' };
    },
    async updateRole(id, role) {
      calls.push(['updateRole', id, role]);
      return { id, role };
    },
    async setManagerActive(id, active) {
      calls.push(['setManagerActive', id, active]);
      return { id, active };
    },
  };
  const router = createUserRouter({
    controller: createUserController(service),
    authenticate: authenticateAs({ id: 'admin-1', role: 'Admin' }),
  });

  await requestWithUserRouter(router, async (url) => {
    let response = await fetch(`${url}?search=alex&role=catering-manager&status=active`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/user-1`);
    assert.equal(response.status, 200);
    response = await fetch(`${url}/user-1/authorize-manager`, { method: 'PATCH' });
    assert.equal(response.status, 200);
    response = await fetch(`${url}/user-1/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Customer' }),
    });
    assert.equal(response.status, 200);
    response = await fetch(`${url}/user-2/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Admin' }),
    });
    assert.equal(response.status, 200);
    response = await fetch(`${url}/user-1/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    assert.equal(response.status, 200);
  });

  assert.deepEqual(calls.map(([method]) => method), [
    'list',
    'getById',
    'authorizeManager',
    'updateRole',
    'updateRole',
    'setManagerActive',
  ]);
  assert.equal(calls[0][1].role, 'catering-manager');
  assert.equal(calls[3][2], 'Customer');
  assert.equal(calls[4][2], 'Admin');
  assert.equal(calls[5][2], false);
});

test('non-admin users cannot list user records or change roles', async () => {
  await requestWithUserRouter(
    createUserRouter({
      authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
    }),
    async (url) => {
      let response = await fetch(url);
      assert.equal(response.status, 403);
      response = await fetch(`${url}/user-2/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'Admin' }),
      });
      assert.equal(response.status, 403);
    },
  );
});

test('user list rejects invalid pagination', async () => {
  await requestWithUserRouter(
    createUserRouter({
      authenticate: authenticateAs({ id: 'admin-1', role: 'admin' }),
      controller: createUserController({
        async list() {
          assert.fail('invalid query must not reach the controller');
        },
      }),
    }),
    async (url) => {
      const response = await fetch(`${url}?page=0`);
      assert.equal(response.status, 400);
    },
  );
});

test('user role endpoint accepts administrator assignment and rejects unknown fields', async () => {
  const roleUpdates = [];
  await requestWithUserRouter(
    createUserRouter({
      authenticate: authenticateAs({ id: 'admin-1', role: 'Admin' }),
      controller: createUserController({
        async updateRole(id, role) {
          roleUpdates.push({ id, role });
          return { id, role };
        },
      }),
    }),
    async (url) => {
      const adminResponse = await fetch(`${url}/user-1/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'Admin' }),
      });
      assert.equal(adminResponse.status, 200);
      assert.deepEqual((await adminResponse.json()).data, { id: 'user-1', role: 'Admin' });

      for (const body of [{ role: 'Catering Manager', banned: false }]) {
        const response = await fetch(`${url}/user-1/role`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        assert.equal(response.status, 400);
      }
    },
  );
  assert.deepEqual(roleUpdates, [{ id: 'user-1', role: 'Admin' }]);
});
