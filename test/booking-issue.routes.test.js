import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createBookingIssueController } from '../src/modules/booking-issues/booking-issue.controller.js';
import { createBookingIssueRouter } from '../src/modules/booking-issues/booking-issue.routes.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';
const issueId = '64b64c0f9f1f1f1f1f1f3333';

async function requestWithRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function authenticateAs(user) {
  return (req, _res, next) => {
    if (user) req.authUser = user;
    next();
  };
}

function createRecordingService(calls) {
  return Object.fromEntries([
    ['create', async (...args) => {
      calls.push(['create', ...args]);
      return { id: issueId, bookingId, status: 'Open' };
    }],
    ['listMine', async (...args) => {
      calls.push(['listMine', ...args]);
      return {
        items: [],
        pagination: { totalCount: 0, currentPage: args[0].page, totalPages: 0, pageSize: args[0].limit },
      };
    }],
    ['getMineById', async (...args) => {
      calls.push(['getMineById', ...args]);
      return { id: issueId, status: 'Open' };
    }],
    ['listForAdmin', async (...args) => {
      calls.push(['listForAdmin', ...args]);
      return {
        items: [],
        pagination: { totalCount: 0, currentPage: args[0].page, totalPages: 0, pageSize: args[0].limit },
      };
    }],
    ['getSummary', async (...args) => {
      calls.push(['getSummary', ...args]);
      return {
        totalIssues: 0,
        openIssues: 0,
        underReviewIssues: 0,
        resolvedIssues: 0,
        dismissedIssues: 0,
      };
    }],
    ['getForAdmin', async (...args) => {
      calls.push(['getForAdmin', ...args]);
      return { id: issueId, adminNotes: 'private' };
    }],
    ['updateStatus', async (...args) => {
      calls.push(['updateStatus', ...args]);
      return { id: issueId, status: args[1].status };
    }],
    ['updateNotes', async (...args) => {
      calls.push(['updateNotes', ...args]);
      return { id: issueId, adminNotes: args[1] };
    }],
  ]);
}

test('customer issue routes validate requests and scope calls to the authenticated customer', async () => {
  const calls = [];
  const controller = createBookingIssueController(createRecordingService(calls));
  const router = createBookingIssueRouter({
    controller,
    authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
  });

  await requestWithRouter(router, async (url) => {
    const created = await fetch(`${url}/customer/booking-issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId,
        type: 'Service Quality',
        description: 'Some included menu items were missing.',
      }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).data.status, 'Open');

    const list = await fetch(`${url}/customer/booking-issues?page=2&limit=5`);
    assert.equal(list.status, 200);
    assert.equal((await list.json()).data.pagination.currentPage, 2);

    const detail = await fetch(`${url}/customer/booking-issues/${issueId}`);
    assert.equal(detail.status, 200);

    const invalidId = await fetch(`${url}/customer/booking-issues/not-an-id`);
    assert.equal(invalidId.status, 400);
    const invalidType = await fetch(`${url}/customer/booking-issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId,
        type: 'Bad Service',
        description: 'A sufficiently detailed issue description.',
      }),
    });
    assert.equal(invalidType.status, 400);
    assert.equal((await invalidType.json()).error.code, 'VALIDATION_ERROR');

    const adminOnly = await fetch(`${url}/admin/booking-issues`);
    assert.equal(adminOnly.status, 403);
  });

  assert.deepEqual(calls.map(([method]) => method), [
    'create',
    'listMine',
    'getMineById',
  ]);
  assert.equal(calls[0][2], 'customer-1');
  assert.deepEqual(calls[1][1], { page: 2, limit: 5 });
  assert.equal(calls[2][1], issueId);
});

test('admin routes expose summary, filtered pagination, status changes, and private notes', async () => {
  const calls = [];
  const controller = createBookingIssueController(createRecordingService(calls));
  const router = createBookingIssueRouter({
    controller,
    authenticate: authenticateAs({ id: 'admin-1', role: 'Admin' }),
  });

  await requestWithRouter(router, async (url) => {
    const summary = await fetch(`${url}/admin/booking-issues/summary`);
    assert.equal(summary.status, 200);
    assert.equal((await summary.json()).data.totalIssues, 0);

    const list = await fetch(
      `${url}/admin/booking-issues?search=menu&status=Open&type=Service%20Quality&sort=created_asc&page=2&limit=10`,
    );
    assert.equal(list.status, 200);
    const filters = calls.find(([method]) => method === 'listForAdmin')[1];
    assert.deepEqual(filters, {
      page: 2,
      limit: 10,
      search: 'menu',
      status: 'Open',
      type: 'Service Quality',
      sort: 'created_asc',
    });

    const detail = await fetch(`${url}/admin/booking-issues/${issueId}`);
    assert.equal((await detail.json()).data.adminNotes, 'private');

    const missingResolution = await fetch(`${url}/admin/booking-issues/${issueId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Resolved' }),
    });
    assert.equal(missingResolution.status, 400);

    const status = await fetch(`${url}/admin/booking-issues/${issueId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'Resolved',
        resolutionMessage: 'The missing items were delivered.',
      }),
    });
    assert.equal(status.status, 200);
    const notes = await fetch(`${url}/admin/booking-issues/${issueId}/notes`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminNotes: 'Contacted the manager.' }),
    });
    assert.equal(notes.status, 200);
    assert.equal((await notes.json()).data.adminNotes, 'Contacted the manager.');

    const customerOnly = await fetch(`${url}/customer/booking-issues`);
    assert.equal(customerOnly.status, 403);
  });

  assert.deepEqual(calls.map(([method]) => method), [
    'getSummary',
    'listForAdmin',
    'getForAdmin',
    'updateStatus',
    'updateNotes',
  ]);
  assert.equal(calls[3][3], 'admin-1');
});

test('booking issue routes reject requests without an authenticated identity', async () => {
  const router = createBookingIssueRouter({
    controller: createBookingIssueController(createRecordingService([])),
    authenticate: authenticateAs(null),
  });

  await requestWithRouter(router, async (url) => {
    const response = await fetch(`${url}/customer/booking-issues`);
    assert.equal(response.status, 401);
  });
});
