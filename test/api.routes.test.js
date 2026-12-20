import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createCategoryController } from '../src/modules/categories/category.controller.js';
import { createCategoryRouter } from '../src/modules/categories/category.routes.js';
import { createPackageController } from '../src/modules/packages/package.controller.js';
import { createPackageRouter } from '../src/modules/packages/package.routes.js';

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

function authenticateAs(user) {
  return (req, _res, next) => {
    req.authUser = user;
    next();
  };
}

test('category reads remain public and admins can write', async () => {
  const calls = [];
  const controller = createCategoryController({
    async create(input) {
      calls.push(['create', input]);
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
      calls.push(['delete', id]);
    },
  });

  await requestWithRouter(
    '/api/v1/categories',
    createCategoryRouter({
      controller,
      authenticate: authenticateAs({ id: 'admin-1', role: 'admin' }),
    }),
    async (url) => {
      let response = await fetch(url);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data[0].isActive, true);

      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Desserts' }),
      });
      assert.equal(response.status, 201);
      assert.equal((await response.json()).data.name, 'Desserts');
      assert.equal(calls.filter(([operation]) => operation === 'create').length, 1);
    },
  );
});

test('package writes are manager-only and assign packages to the authenticated owner', async () => {
  const calls = [];
  const pagination = (query) => ({
    items: [],
    pagination: {
      totalCount: 0,
      currentPage: query.page,
      totalPages: 0,
      pageSize: query.limit,
    },
  });
  const controller = createPackageController({
    async create(input) {
      calls.push(['create', input]);
      return { ...input, managerId: 'manager-1' };
    },
    async listPublished(query) {
      return pagination(query);
    },
    async getById(id) {
      return { _id: id, status: 'published' };
    },
    async listMine(query, managerId) {
      calls.push(['listMine', { ...query, managerId }]);
      return pagination(query);
    },
    async listAll(query) {
      calls.push(['listAll', query]);
      return pagination(query);
    },
    async getAdminById(id) {
      calls.push(['getAdminById', id]);
      return { id, status: 'draft' };
    },
    async adminUpdate(id, input) {
      calls.push(['adminUpdate', id, input]);
      return { _id: id, ...input };
    },
    async updateVisibility(id, status) {
      calls.push(['updateVisibility', id, status]);
      return { _id: id, status };
    },
    async adminArchive(id) {
      calls.push(['adminArchive', id]);
      return { _id: id, status: 'archived' };
    },
    async update(id, input) {
      return { _id: id, ...input, managerId: 'manager-1' };
    },
    async archive(id, managerId) {
      calls.push(['archive', id, managerId]);
      return { _id: id, status: 'archived', managerId };
    },
    async addMenuItem(id, input) {
      return { _id: id, menuItems: [input] };
    },
    async updateMenuItem(id, menuItemId, input) {
      return { _id: id, menuItemId, ...input };
    },
    async removeMenuItem(id, menuItemId) {
      return { _id: id, menuItemId };
    },
  });

  await requestWithRouter(
    '/api/v1/packages',
    createPackageRouter({
      controller,
      authenticate: authenticateAs({
        id: 'manager-1',
        role: 'Catering Manager',
      }),
      authenticateAdmin: authenticateAs({ id: 'admin-1', role: 'Admin' }),
    }),
    async (url) => {
      const body = {
        name: 'Garden Buffet',
        description: 'A balanced menu for celebrations and business events.',
        additionalInformation: 'Please share dietary requirements before booking.',
        categoryId: '64b64c0f9f1f1f1f1f1f1111',
        pricePerPerson: 42.5,
        minimumGuestCount: 15,
        menuItems: [{
          name: 'Herbed rice',
          description: 'Steamed rice with fresh herbs.',
          foodCategory: 'Main',
          image: 'https://images.example.com/herbed-rice.jpg',
        }],
      };

      let response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 201);
      const createdPackage = (await response.json()).data;
      assert.equal(createdPackage.managerId, 'manager-1');
      assert.equal(createdPackage.additionalInformation, body.additionalInformation);
      assert.deepEqual(createdPackage.menuItems, body.menuItems);
      assert.equal(calls.find(([operation]) => operation === 'create')[1].name, body.name);

      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, managerId: 'spoofed-manager' }),
      });
      assert.equal(response.status, 400);

      response = await fetch(`${url}/mine?page=2&limit=5&search=Garden&categoryId=64b64c0f9f1f1f1f1f1f1111`);
      assert.equal(response.status, 200);
      const allPackagesQuery = calls.find(([operation]) => operation === 'listMine')[1];
      assert.equal(allPackagesQuery.page, 2);
      assert.equal(allPackagesQuery.limit, 5);
      assert.equal(allPackagesQuery.search, 'Garden');
      assert.equal(allPackagesQuery.categoryId, '64b64c0f9f1f1f1f1f1f1111');
      assert.equal(allPackagesQuery.managerId, 'manager-1');

      response = await fetch(`${url}/64b64c0f9f1f1f1f1f1f2222`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data.status, 'published');

      response = await fetch(`${url}/64b64c0f9f1f1f1f1f1f2222`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Publicly Updated Buffet' }),
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data.name, 'Publicly Updated Buffet');

      response = await fetch(`${url}/64b64c0f9f1f1f1f1f1f2222`, {
        method: 'DELETE',
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data.status, 'archived');
      assert.deepEqual(calls.find(([operation]) => operation === 'archive').slice(1), [
        '64b64c0f9f1f1f1f1f1f2222',
        'manager-1',
      ]);

      response = await fetch(`${url}/admin?page=2&limit=5&status=archived`);
      assert.equal(response.status, 200);
      assert.equal(calls.find(([operation]) => operation === 'listAll')[1].status, 'archived');

      response = await fetch(`${url}/admin/64b64c0f9f1f1f1f1f1f2222`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data.status, 'draft');

      response = await fetch(`${url}/admin/64b64c0f9f1f1f1f1f1f2222`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Admin Reviewed Buffet' }),
      });
      assert.equal(response.status, 200);
      response = await fetch(`${url}/admin/64b64c0f9f1f1f1f1f1f2222/visibility`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'draft' }),
      });
      assert.equal(response.status, 200);
      response = await fetch(`${url}/admin/64b64c0f9f1f1f1f1f1f2222`, {
        method: 'DELETE',
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data.status, 'archived');
    },
  );

  await requestWithRouter(
    '/api/v1/packages',
    createPackageRouter({
      authenticateAdmin: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
    }),
    async (url) => {
      for (const path of [
        '/admin',
        '/admin/64b64c0f9f1f1f1f1f1f2222',
      ]) {
        const response = await fetch(`${url}${path}`);
        assert.equal(response.status, 403);
      }
    },
  );
});

test('protected API writes reject requests without an authenticated session', async () => {
  await requestWithRouter(
    '/api/v1/categories',
    createCategoryRouter(),
    async (url) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Desserts' }),
      });

      test('a customer cannot use manager package endpoints', async () => {
        await requestWithRouter(
          '/api/v1/packages',
          createPackageRouter({
            authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
          }),
          async (url) => {
            const response = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: 'Garden Buffet',
                description: 'A balanced menu for celebrations and business events.',
                categoryId: '64b64c0f9f1f1f1f1f1f1111',
                pricePerPerson: 42.5,
                minimumGuestCount: 15,
              }),
            });
            assert.equal(response.status, 403);
          },
        );
      });
      assert.equal(response.status, 401);
    },
  );

  await requestWithRouter(
    '/api/v1/packages',
    createPackageRouter(),
    async (url) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Garden Buffet',
          description: 'A balanced menu for celebrations and business events.',
          categoryId: '64b64c0f9f1f1f1f1f1f1111',
          pricePerPerson: 42.5,
          minimumGuestCount: 15,
        }),
      });
      assert.equal(response.status, 401);
    },
  );
});
