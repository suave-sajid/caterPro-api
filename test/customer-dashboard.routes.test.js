import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createBookingController } from '../src/modules/bookings/booking.controller.js';
import { createCustomerController } from '../src/modules/customers/customer.controller.js';
import { createCustomerDashboardRouter } from '../src/modules/customers/customer-dashboard.routes.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';

async function requestWithRouter(router, action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/customer', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/customer`);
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

function createRouter(calls, user = { id: 'customer-1', role: 'customer' }) {
  return createCustomerDashboardRouter({
    customersController: createCustomerController({
      async getDashboardOverview(id) {
        calls.push(['overview', id]);
        return { totalBookings: 2, outstandingPaymentAmount: 500 };
      },
    }),
    bookingsController: createBookingController({
      async listMine(query, id) {
        calls.push(['list', query, id]);
        return { items: [], pagination: { currentPage: query.page } };
      },
      async listUpcomingMine(query, id) {
        calls.push(['upcoming', query, id]);
        return [];
      },
      async getMineById(id, customerId) {
        calls.push(['details', id, customerId]);
        return { id, package: { name: 'Buffet' } };
      },
      async cancel(id, customerId) {
        calls.push(['cancel', id, customerId]);
        return { id, bookingStatus: 'cancelled' };
      },
    }),
    authenticate: authenticateAs(user),
  });
}

test('customer dashboard and booking routes use the authenticated customer and validated filters', async () => {
  const calls = [];
  await requestWithRouter(createRouter(calls), async (url) => {
    let response = await fetch(`${url}/dashboard/overview`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.outstandingPaymentAmount, 500);

    response = await fetch(
      `${url}/bookings?bookingStatus=confirmed&paymentStatus=due&eventDateFrom=2027-01-01&sort=event_date_asc&page=2&limit=5`,
    );
    assert.equal(response.status, 200);

    response = await fetch(`${url}/bookings/upcoming?limit=3`);
    assert.equal(response.status, 200);

    response = await fetch(`${url}/bookings/${bookingId}`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.package.name, 'Buffet');

    response = await fetch(`${url}/bookings/${bookingId}/cancel`, { method: 'PATCH' });
    assert.equal(response.status, 200);
  });

  assert.deepEqual(calls.map(([name]) => name), [
    'overview',
    'list',
    'upcoming',
    'details',
    'cancel',
  ]);
  assert.equal(calls[0][1], 'customer-1');
  assert.equal(calls[1][1].bookingStatus, 'confirmed');
  assert.equal(calls[1][1].paymentStatus, 'due');
  assert.ok(calls[1][1].eventDateFrom instanceof Date);
  assert.equal(calls[1][1].sort, 'event_date_asc');
  assert.equal(calls[1][2], 'customer-1');
  assert.deepEqual(calls[2].slice(1), [{ limit: 3 }, 'customer-1']);
  assert.deepEqual(calls[3].slice(1), [bookingId, 'customer-1']);
  assert.deepEqual(calls[4].slice(1), [bookingId, 'customer-1']);
});

test('customer booking routes reject invalid filters and non-customer roles', async () => {
  const calls = [];
  await requestWithRouter(createRouter(calls), async (url) => {
    assert.equal((await fetch(`${url}/bookings?sort=createdAt`)).status, 400);
    assert.equal((await fetch(`${url}/bookings/upcoming?limit=50`)).status, 400);
  });
  assert.equal(calls.length, 0);

  await requestWithRouter(
    createRouter([], { id: 'manager-1', role: 'catering-manager' }),
    async (url) => {
      const response = await fetch(`${url}/bookings`);
      assert.equal(response.status, 403);
    },
  );
});
