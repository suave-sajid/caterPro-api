import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createReviewController } from '../src/modules/reviews/review.controller.js';
import { createReviewRouter } from '../src/modules/reviews/review.routes.js';

const reviewId = '507f1f77bcf86cd799439011';
const bookingId = '507f1f77bcf86cd799439012';

async function requestWithReviewRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/reviews', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/reviews`);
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

function createRecordingController(calls) {
  return createReviewController({
    async listFeatured() {
      calls.push(['featured']);
      return [];
    },
    async listMine(query, customerId) {
      calls.push(['mine', query, customerId]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async getForBooking(id, customerId) {
      calls.push(['booking', id, customerId]);
      return null;
    },
    async create(input, customerId) {
      calls.push(['create', input, customerId]);
      return { id: reviewId, bookingId: input.bookingId, rating: input.rating };
    },
    async getMineById(id, customerId) {
      calls.push(['get', id, customerId]);
      return { id, bookingId, rating: 5 };
    },
    async update(id, changes, customerId) {
      calls.push(['update', id, changes, customerId]);
      return { id, bookingId, ...changes };
    },
    async delete(id, customerId) {
      calls.push(['delete', id, customerId]);
      return { id };
    },
    async listForAdmin(query) {
      calls.push(['adminList', query]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async hideForAdmin(id) {
      calls.push(['hide', id]);
      return { id, isHidden: true };
    },
  });
}

test('review routes expose public testimonials and customer-owned CRUD endpoints', async () => {
  const calls = [];
  const controller = createRecordingController(calls);
  const customerRouter = createReviewRouter({
    controller,
    authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
  });

  await requestWithReviewRouter(createReviewRouter({ controller }), async (url) => {
    const response = await fetch(`${url}/featured`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, []);
  });

  await requestWithReviewRouter(customerRouter, async (url) => {
    const listResponse = await fetch(`${url}/mine?page=2&limit=5`);
    assert.equal(listResponse.status, 200);
    assert.equal((await listResponse.json()).data.pagination.currentPage, 2);

    const bookingResponse = await fetch(`${url}/booking/${bookingId}`);
    assert.equal(bookingResponse.status, 200);
    assert.equal((await bookingResponse.json()).data, null);

    const createResponse = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId,
        rating: 5,
        comment: 'Wonderful catering service.',
      }),
    });
    assert.equal(createResponse.status, 201);

    const getResponse = await fetch(`${url}/${reviewId}`);
    assert.equal(getResponse.status, 200);

    const updateResponse = await fetch(`${url}/${reviewId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: 4, comment: 'Very good catering.' }),
    });
    assert.equal(updateResponse.status, 200);

    const deleteResponse = await fetch(`${url}/${reviewId}`, { method: 'DELETE' });
    assert.equal(deleteResponse.status, 200);
  });

  assert.deepEqual(calls, [
    ['featured'],
    ['mine', { page: 2, limit: 5 }, 'customer-1'],
    ['booking', bookingId, 'customer-1'],
    ['create', {
      bookingId,
      rating: 5,
      comment: 'Wonderful catering service.',
    }, 'customer-1'],
    ['get', reviewId, 'customer-1'],
    ['update', reviewId, { rating: 4, comment: 'Very good catering.' }, 'customer-1'],
    ['delete', reviewId, 'customer-1'],
  ]);
});

test('admin can list and hide reviews through protected routes', async () => {
  const calls = [];
  const router = createReviewRouter({
    controller: createRecordingController(calls),
    authenticate: authenticateAs({ id: 'admin-1', role: 'Admin' }),
  });

  await requestWithReviewRouter(router, async (url) => {
    const listResponse = await fetch(`${url}/admin?page=1&isHidden=true`);
    assert.equal(listResponse.status, 200);
    const hideResponse = await fetch(`${url}/admin/${reviewId}/hide`, {
      method: 'PATCH',
    });
    assert.equal(hideResponse.status, 200);
    assert.equal((await hideResponse.json()).data.isHidden, true);
  });

  assert.deepEqual(calls, [
    ['adminList', { page: 1, limit: 20, isHidden: true }],
    ['hide', reviewId],
  ]);
});

test('review routes reject invalid input, unauthorized roles, and missing authentication', async () => {
  const calls = [];
  const controller = createRecordingController(calls);
  const customerRouter = createReviewRouter({
    controller,
    authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
  });

  await requestWithReviewRouter(customerRouter, async (url) => {
    const invalidCreateBodies = [
      { bookingId, rating: 6, comment: 'Too many stars.' },
      { bookingId, rating: 5, comment: '  ' },
      { bookingId, rating: 5, comment: 'Valid comment.', customerId: 'customer-2' },
      { bookingId, rating: 5, comment: 'Valid comment.', isHidden: true },
    ];
    for (const body of invalidCreateBodies) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
    }

    const emptyUpdate = await fetch(`${url}/${reviewId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(emptyUpdate.status, 400);
    const protectedUpdate = await fetch(`${url}/${reviewId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isHidden: true }),
    });
    assert.equal(protectedUpdate.status, 400);
    const adminOnly = await fetch(`${url}/admin`);
    assert.equal(adminOnly.status, 403);
  });
  assert.equal(calls.length, 0);

  await requestWithReviewRouter(createReviewRouter({
    controller,
    authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
  }), async (url) => {
    const response = await fetch(`${url}/mine`);
    assert.equal(response.status, 403);
  });

  await requestWithReviewRouter(createReviewRouter({ controller }), async (url) => {
    const response = await fetch(`${url}/mine`);
    assert.equal(response.status, 401);
  });
});
