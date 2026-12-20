import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createBookingController } from '../src/modules/bookings/booking.controller.js';
import { createBookingRouter } from '../src/modules/bookings/booking.routes.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';
const packageId = '64b64c0f9f1f1f1f1f1f1111';

async function requestWithRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/bookings', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/bookings`);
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

function createService() {
  const calls = [];
  const service = Object.fromEntries([
    'create',
    'listMine',
    'getMineById',
    'cancel',
    'listReceived',
    'getReceivedById',
    'listEvents',
    'getEventById',
    'updateEventProgress',
    'confirm',
    'reject',
    'complete',
    'listAdmin',
    'getAdminById',
  ].map((method) => [method, async (...args) => {
    calls.push([method, ...args]);
    return { method, args };
  }]));
  return { service, calls };
}

const validBookingBody = {
  packageId,
  eventDate: '2035-01-01T10:00:00.000Z',
  eventLocation: 'Community Hall',
  guestCount: 20,
};

test('booking customer, manager, and admin routes invoke their scoped operations', async () => {
  const { service, calls } = createService();
  const controller = createBookingController(service);

  await requestWithRouter(
    createBookingRouter({
      controller,
      authenticate: authenticateAs({ id: 'customer-1', role: 'Customer' }),
    }),
    async (url) => {
      let response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validBookingBody),
      });
      assert.equal(response.status, 201);

      response = await fetch(`${url}/mine?page=2&limit=5`);
      assert.equal(response.status, 200);
      response = await fetch(`${url}/${bookingId}`);
      assert.equal(response.status, 200);
      response = await fetch(`${url}/${bookingId}/cancel`, { method: 'PATCH' });
      assert.equal(response.status, 200);

      response = await fetch(`${url}/received`);
      assert.equal(response.status, 403);
      response = await fetch(`${url}/received/${bookingId}`);
      assert.equal(response.status, 403);
      response = await fetch(`${url}/events`);
      assert.equal(response.status, 403);
      response = await fetch(`${url}/admin`);
      assert.equal(response.status, 403);
    },
  );

  await requestWithRouter(
    createBookingRouter({
      controller,
      authenticate: authenticateAs({ id: 'manager-1', role: 'Catering Manager' }),
    }),
    async (url) => {
      for (const action of ['received', `${bookingId}/confirm`, `${bookingId}/reject`, `${bookingId}/complete`]) {
        const response = await fetch(`${url}/${action}`, {
          method: action === 'received' ? 'GET' : 'PATCH',
        });
        assert.equal(response.status, 200);
      }
      const filtered = await fetch(
        `${url}/received?search=Taylor&bookingStatus=pending&eventDateFrom=2027-01-01&eventDateTo=2027-12-31&page=2&limit=5`,
      );
      assert.equal(filtered.status, 200);
      const filteredQuery = calls.find(
        ([method, query]) => method === 'listReceived' && query.search === 'Taylor',
      )[1];
      assert.equal(filteredQuery.search, 'Taylor');
      assert.equal(filteredQuery.bookingStatus, 'pending');
      assert.ok(filteredQuery.eventDateFrom instanceof Date);
      assert.ok(filteredQuery.eventDateTo instanceof Date);
      assert.equal(filteredQuery.page, 2);
      const details = await fetch(`${url}/received/${bookingId}`);
      assert.equal(details.status, 200);
      const events = await fetch(
        `${url}/events?search=Taylor&eventStatus=preparation&eventDateFrom=2027-01-01&eventDateTo=2027-12-31&page=2&limit=5`,
      );
      assert.equal(events.status, 200);
      const eventsQuery = calls.find(([method]) => method === 'listEvents')[1];
      assert.equal(eventsQuery.search, 'Taylor');
      assert.equal(eventsQuery.eventStatus, 'preparation');
      assert.ok(eventsQuery.eventDateFrom instanceof Date);
      assert.ok(eventsQuery.eventDateTo instanceof Date);
      assert.equal(eventsQuery.page, 2);
      const eventDetails = await fetch(`${url}/events/${bookingId}`);
      assert.equal(eventDetails.status, 200);
      const progress = await fetch(`${url}/events/${bookingId}/progress`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventStatus: 'in_progress' }),
      });
      assert.equal(progress.status, 200);
      const spoofedManager = await fetch(`${url}/received?managerId=manager-2`);
      assert.equal(spoofedManager.status, 400);
      const forbidden = await fetch(`${url}/mine`);
      assert.equal(forbidden.status, 403);
    },
  );

  await requestWithRouter(
    createBookingRouter({
      controller,
      authenticate: authenticateAs({ id: 'admin-1', role: 'Admin' }),
    }),
    async (url) => {
      const response = await fetch(
        `${url}/admin?page=2&limit=10&managerId=manager-1&eventDateFrom=2027-01-01T00%3A00%3A00.000Z&eventDateTo=2027-12-31T23%3A59%3A59.999Z&bookingStatus=completed&paymentStatus=due&search=Taylor`,
      );
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.data.method, 'listAdmin');
      const listCall = calls.find(([method]) => method === 'listAdmin');
      assert.equal(listCall[1].managerId, 'manager-1');
      assert.equal(listCall[1].bookingStatus, 'completed');
      assert.equal(listCall[1].paymentStatus, 'due');
      assert.equal(listCall[1].search, 'Taylor');
      assert.ok(listCall[1].eventDateFrom instanceof Date);
      const details = await fetch(`${url}/admin/${bookingId}`);
      assert.equal(details.status, 200);
      const invalidRange = await fetch(
        `${url}/admin?eventDateFrom=2027-12-31T00%3A00%3A00.000Z&eventDateTo=2027-01-01T00%3A00%3A00.000Z`,
      );
      assert.equal(invalidRange.status, 400);
    },
  );

  assert.equal(calls.filter(([method]) => method === 'create')[0][2], 'customer-1');
  assert.equal(calls.filter(([method]) => method === 'listReceived')[0][2], 'manager-1');
  assert.equal(calls.find(([method]) => method === 'getReceivedById')[1], bookingId);
  assert.equal(calls.find(([method]) => method === 'getEventById')[1], bookingId);
  assert.equal(calls.find(([method]) => method === 'updateEventProgress')[3], 'in_progress');
  assert.equal(calls.filter(([method]) => method === 'confirm')[0][2], 'manager-1');
  assert.equal(calls.filter(([method]) => method === 'listAdmin')[0][1].page, 2);
});

test('booking creation rejects client-supplied ownership, price, or status fields', async () => {
  await requestWithRouter(
    createBookingRouter({
      authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
    }),
    async (url) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validBookingBody,
          customerId: 'spoofed-customer',
          managerId: 'spoofed-manager',
          totalPrice: 1,
          bookingStatus: 'completed',
          paymentStatus: 'paid',
        }),
      });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
    },
  );
});

test('booking creation validates future event dates and integer guest counts', async () => {
  await requestWithRouter(
    createBookingRouter({
      authenticate: authenticateAs({ id: 'customer-1', role: 'customer' }),
    }),
    async (url) => {
      for (const body of [
        { ...validBookingBody, eventDate: '2020-01-01T10:00:00.000Z' },
        { ...validBookingBody, eventDate: '2035-02-31T10:00:00.000Z' },
        { ...validBookingBody, guestCount: 20.5 },
      ]) {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
      }
    },
  );
});
