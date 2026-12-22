import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import app from '../src/app.js';

test('main app mounts all API modules with CORS', async () => {
  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await fetch(`${baseUrl}/api/v1/health`);
    const healthBody = await health.json();
    assert.equal(health.status, 503);
    assert.equal(healthBody.error.code, 'DATABASE_UNAVAILABLE');

    const category = await fetch(`${baseUrl}/api/v1/categories/not-an-id`);
    assert.equal(category.status, 400);
    assert.equal((await category.json()).error.code, 'VALIDATION_ERROR');

    const cateringPackage = await fetch(`${baseUrl}/api/v1/packages/not-an-id`);
    assert.equal(cateringPackage.status, 400);
    assert.equal((await cateringPackage.json()).error.code, 'VALIDATION_ERROR');

    const assistant = await fetch(`${baseUrl}/api/v1/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'system', content: 'invalid' }] }),
    });
    assert.equal(assistant.status, 400);
    assert.equal((await assistant.json()).error.code, 'VALIDATION_ERROR');

    const booking = await fetch(`${baseUrl}/api/v1/bookings/not-an-id`);
    assert.equal(booking.status, 401);
    assert.equal((await booking.json()).error.code, 'UNAUTHENTICATED');

    const admin = await fetch(`${baseUrl}/api/v1/admin/dashboard`);
    assert.equal(admin.status, 401);
    assert.equal((await admin.json()).error.code, 'UNAUTHENTICATED');

    const managerOverview = await fetch(`${baseUrl}/api/v1/manager/overview`);
    assert.equal(managerOverview.status, 401);
    assert.equal((await managerOverview.json()).error.code, 'UNAUTHENTICATED');

    const managerPayments = await fetch(`${baseUrl}/api/v1/manager/payments`);
    assert.equal(managerPayments.status, 401);
    assert.equal((await managerPayments.json()).error.code, 'UNAUTHENTICATED');

    const adminUsers = await fetch(`${baseUrl}/api/v1/users`);
    assert.equal(adminUsers.status, 401);
    assert.equal((await adminUsers.json()).error.code, 'UNAUTHENTICATED');

    const adminPackages = await fetch(`${baseUrl}/api/v1/packages/admin`);
    assert.equal(adminPackages.status, 401);
    assert.equal((await adminPackages.json()).error.code, 'UNAUTHENTICATED');

    const customerDashboard = await fetch(`${baseUrl}/api/v1/customers/dashboard`);
    assert.equal(customerDashboard.status, 401);
    assert.equal((await customerDashboard.json()).error.code, 'UNAUTHENTICATED');

    const customerOverview = await fetch(
      `${baseUrl}/api/v1/customer/dashboard/overview`,
    );
    assert.equal(customerOverview.status, 401);
    assert.equal((await customerOverview.json()).error.code, 'UNAUTHENTICATED');

    const customerBookingIssues = await fetch(
      `${baseUrl}/api/v1/customer/booking-issues`,
    );
    assert.equal(customerBookingIssues.status, 401);
    assert.equal((await customerBookingIssues.json()).error.code, 'UNAUTHENTICATED');

    const adminBookingIssues = await fetch(
      `${baseUrl}/api/v1/admin/booking-issues/summary`,
    );
    assert.equal(adminBookingIssues.status, 401);
    assert.equal((await adminBookingIssues.json()).error.code, 'UNAUTHENTICATED');

    const customerBookings = await fetch(`${baseUrl}/api/v1/customer/bookings`);
    assert.equal(customerBookings.status, 401);
    assert.equal((await customerBookings.json()).error.code, 'UNAUTHENTICATED');

    const pluralCustomerBookings = await fetch(`${baseUrl}/api/v1/customers/bookings`);
    assert.equal(pluralCustomerBookings.status, 401);
    assert.equal((await pluralCustomerBookings.json()).error.code, 'UNAUTHENTICATED');

    const customerPayments = await fetch(`${baseUrl}/api/v1/customers/payments`);
    assert.equal(customerPayments.status, 401);
    assert.equal((await customerPayments.json()).error.code, 'UNAUTHENTICATED');

    const bookingPaymentStatus = await fetch(
      `${baseUrl}/api/v1/customers/bookings/64b64c0f9f1f1f1f1f1f2222/payment`,
    );
    assert.equal(bookingPaymentStatus.status, 401);
    assert.equal((await bookingPaymentStatus.json()).error.code, 'UNAUTHENTICATED');

    const notifications = await fetch(`${baseUrl}/api/v1/notifications`);
    assert.equal(notifications.status, 401);
    assert.equal((await notifications.json()).error.code, 'UNAUTHENTICATED');

    const checkout = await fetch(`${baseUrl}/api/payments/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId: '64b64c0f9f1f1f1f1f1f2222' }),
    });
    assert.equal(checkout.status, 401);
    assert.equal((await checkout.json()).error.code, 'UNAUTHENTICATED');

    const preflight = await fetch(`${baseUrl}/api/v1/packages`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      'http://localhost:5173',
    );
    assert.match(preflight.headers.get('access-control-allow-headers'), /authorization/i);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
