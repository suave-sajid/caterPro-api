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
        'role',
        'banned',
        'createdAt',
      ]);
      assert.equal(result.items[0].id, 'user-1');
      assert.equal(result.items[0].name, 'Taylor Example');
      assert.equal(result.items[0].banned, true);
      assert.equal(result.items[0].password, undefined);
      assert.equal(result.pagination.pageSize, 5);
    },
  );
});

test('non-admin users cannot list user records', async () => {
  await requestWithUserRouter(
    createUserRouter({
      authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
    }),
    async (url) => {
      const response = await fetch(url);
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
