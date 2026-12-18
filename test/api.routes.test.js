import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import { createAuthenticate } from '../src/middleware/auth.js';
import errorHandler from '../src/middleware/errorHandler.js';
import {
  createCategoryController,
} from '../src/modules/categories/category.controller.js';
import {
  createCategoryRouter,
} from '../src/modules/categories/category.routes.js';
import {
  createPackageController,
} from '../src/modules/packages/package.controller.js';
import {
  createPackageRouter,
} from '../src/modules/packages/package.routes.js';

async function requestWithRouter(path, router, action) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}${path}`;
    await action(baseUrl);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function testAuthenticator() {
  return createAuthenticate(async (token) => {
    const roles = {
      admin: 'admin',
      manager: 'catering_manager',
      customer: 'customer',
    };
    if (!roles[token]) {
      const error = new Error('Invalid test token.');
      error.code = 'ERR_JWT_INVALID';
      throw error;
    }
    return { sub: `${token}-user`, role: roles[token] };
  });
}

function testOptionalAuthenticator() {
  const authenticate = testAuthenticator();
  return (req, res, next) => (
    req.get('authorization') ? authenticate(req, res, next) : next()
  );
}

test('category API exposes active reads and restricts writes to admins', async () => {
  const serviceCalls = [];
  const controller = createCategoryController({
    async create(input) {
      serviceCalls.push(['create', input]);
      return { _id: 'category-1', ...input, isActive: true };
    },
    async listActive() {
      return [{ _id: 'category-1', name: 'Buffet', isActive: true }];
    },
    async getActiveById(id) {
      return { _id: id, name: 'Buffet', isActive: true };
    },
    async update(id, input) {
      return { _id: id, ...input, isActive: true };
    },
    async setActive(id, isActive) {
      return { _id: id, isActive };
    },
    async delete(id) {
      serviceCalls.push(['delete', id]);
    },
  });
  const router = createCategoryRouter({
    controller,
    authenticateMiddleware: testAuthenticator(),
  });

  await requestWithRouter('/api/v1/categories', router, async (url) => {
    let response = await fetch(url);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data[0].isActive, true);

    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Desserts' }),
    });
    assert.equal(response.status, 401);

    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer customer',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Desserts' }),
    });
    assert.equal(response.status, 403);

    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Desserts', isActive: false }),
    });
    assert.equal(response.status, 400);

    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Desserts' }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).data.name, 'Desserts');
    assert.equal(serviceCalls.filter(([operation]) => operation === 'create').length, 1);
  });
});

test('package routes enforce manager role and reject spoofed ownership fields', async () => {
  const calls = [];
  const controller = createPackageController({
    async create(input, actor) {
      calls.push(['create', input, actor]);
      return { ...input, managerId: actor.userId };
    },
    async listPublished(query) {
      calls.push(['listPublished', query]);
      return { items: [], pagination: { totalCount: 0, currentPage: query.page, totalPages: 0, pageSize: query.limit } };
    },
    async getById(id) {
      return { _id: id, status: 'published' };
    },
    async listMine(query, actor) {
      calls.push(['listMine', query, actor]);
      return { items: [], pagination: { totalCount: 0, currentPage: query.page, totalPages: 0, pageSize: query.limit } };
    },
    async updateOwned(id, input, actor) {
      return { _id: id, ...input, managerId: actor.userId };
    },
    async archiveOwned(id, actor) {
      return { _id: id, status: 'archived', managerId: actor.userId };
    },
    async addMenuItem(id, input, actor) {
      return { _id: id, menuItems: [input], managerId: actor.userId };
    },
    async updateMenuItem(id, menuItemId, input, actor) {
      return { _id: id, menuItemId, managerId: actor.userId };
    },
    async removeMenuItem(id, menuItemId, actor) {
      return { _id: id, menuItemId, managerId: actor.userId };
    },
  });
  const router = createPackageRouter({
    controller,
    authenticateMiddleware: testAuthenticator(),
    optionalAuthenticateMiddleware: testOptionalAuthenticator(),
  });

  await requestWithRouter('/api/v1/packages', router, async (url) => {
    const body = {
      name: 'Garden Buffet',
      description: 'A balanced menu for celebrations and business events.',
      categoryId: '64b64c0f9f1f1f1f1f1f1111',
      pricePerPerson: 42.5,
      minimumGuestCount: 15,
    };

    let response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer customer',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 403);

    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer manager',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...body, managerId: 'spoofed-manager' }),
    });
    assert.equal(response.status, 400);

    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer manager',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.data.managerId, 'manager-user');
    assert.equal(calls.find(([operation]) => operation === 'create')[2].userId, 'manager-user');

    response = await fetch(`${url}/mine?page=2&limit=5`, {
      headers: { Authorization: 'Bearer customer' },
    });
    assert.equal(response.status, 403);

    response = await fetch(`${url}/mine?page=2&limit=5`, {
      headers: { Authorization: 'Bearer manager' },
    });
    assert.equal(response.status, 200);
    const ownQuery = calls.find(([operation]) => operation === 'listMine');
    assert.equal(ownQuery[1].page, 2);
    assert.equal(ownQuery[2].userId, 'manager-user');

    response = await fetch(`${url}/64b64c0f9f1f1f1f1f1f2222`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.status, 'published');
  });
});
