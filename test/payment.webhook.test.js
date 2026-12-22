import assert from 'node:assert/strict';
import Stripe from 'stripe';
import test from 'node:test';
import { createPaymentService } from '../src/modules/payments/payment.service.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';
const paymentId = 'payment-1';
const sessionId = 'cs_test_123';
const webhookSecret = 'whsec_test_example';
const stripe = new Stripe('sk_test_example');

function signedEvent(type, sessionChanges = {}) {
  const session = {
    id: sessionId,
    object: 'checkout.session',
    status: 'complete',
    client_reference_id: bookingId,
    metadata: {
      bookingId,
      paymentId,
      customerId: 'customer-1',
      managerId: 'manager-1',
    },
    currency: 'bdt',
    amount_total: 12525,
    payment_status: 'paid',
    ...sessionChanges,
  };
  const payload = JSON.stringify({
    id: 'evt_test_123',
    object: 'event',
    api_version: '2025-03-31.basil',
    created: Math.floor(Date.now() / 1000),
    data: { object: session },
    livemode: false,
    pending_webhooks: 1,
    request: null,
    type,
  });

  return {
    body: Buffer.from(payload),
    signature: stripe.webhooks.generateTestHeaderString({
      payload,
      secret: webhookSecret,
    }),
  };
}

function createHarness({
  paymentStatus = 'pending',
  bookingStatus = 'completed',
  bookingPaymentStatus = 'due',
  totalPrice = 125.25,
  sessionChanges = {},
} = {}) {
  const payment = {
    _id: paymentId,
    bookingId,
    customerId: 'customer-1',
    managerId: 'manager-1',
    stripeSessionId: sessionId,
    amount: 12525,
    currency: 'bdt',
    status: paymentStatus,
  };
  const booking = {
    _id: bookingId,
    customerId: 'customer-1',
    managerId: 'manager-1',
    totalPrice,
    bookingStatus,
    paymentStatus: bookingPaymentStatus,
  };
  let paymentUpdates = 0;
  let bookingUpdates = 0;
  const paymentIntentRetrievals = [];
  const payments = {
    async findByStripeSessionId(id) {
      return id === payment.stripeSessionId ? { ...payment } : null;
    },
    async markPaidForSession(id, paidAt, stripePaymentIntentId, paymentMethod) {
      if (
        id !== payment.stripeSessionId
        || !['pending', 'failed', 'cancelled'].includes(payment.status)
      ) return null;
      payment.status = 'paid';
      payment.paidAt = paidAt;
      if (stripePaymentIntentId) {
        payment.stripePaymentIntentId = stripePaymentIntentId;
      }
      if (paymentMethod) payment.paymentMethod = paymentMethod;
      paymentUpdates += 1;
      return { ...payment };
    },
    async updatePendingStatusForSession(id, status) {
      if (id !== payment.stripeSessionId || payment.status !== 'pending') return null;
      payment.status = status;
      paymentUpdates += 1;
      return { ...payment };
    },
  };
  const bookings = {
    async findById(id) {
      return id === booking._id ? { ...booking } : null;
    },
    async markPaidIfCompleted(id) {
      if (
        id !== booking._id
        || booking.bookingStatus !== 'completed'
        || booking.paymentStatus === 'paid'
      ) return null;
      booking.paymentStatus = 'paid';
      bookingUpdates += 1;
      return { ...booking };
    },
  };
  const notificationCalls = [];
  const paymentIssueCalls = [];
  const notifications = {
    async notifyPaymentSuccessful(value) {
      notificationCalls.push(value);
    },
    async notifyPaymentIssue(value, status, id) {
      paymentIssueCalls.push([value, status, id]);
    },
  };
  const service = createPaymentService({
    bookings,
    payments,
    notifications,
    logger: { error() {} },
    stripeClientFactory: () => ({
      webhooks: stripe.webhooks,
      paymentIntents: {
        async retrieve(id, options) {
          paymentIntentRetrievals.push([id, options]);
          return {
            id,
            payment_method: { id: 'pm_test_123', type: 'card' },
          };
        },
      },
    }),
    webhookSecret,
  });

  return {
    service,
    payment,
    booking,
    notificationCalls,
    paymentIssueCalls,
    get paymentUpdates() {
      return paymentUpdates;
    },
    get bookingUpdates() {
      return bookingUpdates;
    },
    get paymentIntentRetrievals() {
      return paymentIntentRetrievals;
    },
    async deliver(type, changes = {}, signature) {
      const signed = signedEvent(type, { ...sessionChanges, ...changes });
      return service.handleWebhook(
        signed.body,
        signature === undefined ? signed.signature : signature,
      );
    },
  };
}

test('signed paid events update payment and booking once despite duplicate delivery', async () => {
  const harness = createHarness();

  const first = await harness.deliver(
    'checkout.session.completed',
    { payment_intent: 'pi_test_123' },
  );
  const duplicate = await harness.deliver(
    'checkout.session.completed',
    { payment_intent: 'pi_test_123' },
  );

  assert.deepEqual(first, { received: true, processed: true });
  assert.deepEqual(duplicate, { received: true, processed: false });
  assert.equal(harness.payment.status, 'paid');
  assert.ok(harness.payment.paidAt instanceof Date);
  assert.equal(harness.payment.stripePaymentIntentId, 'pi_test_123');
  assert.equal(harness.payment.paymentMethod, 'card');
  assert.equal(harness.paymentIntentRetrievals.length, 1);
  assert.deepEqual(harness.paymentIntentRetrievals[0], [
    'pi_test_123',
    { expand: ['payment_method'] },
  ]);
  assert.equal(harness.booking.paymentStatus, 'paid');
  assert.equal(harness.paymentUpdates, 1);
  assert.equal(harness.bookingUpdates, 1);
  assert.equal(harness.notificationCalls.length, 2);
  assert.ok(harness.notificationCalls.every(({ paymentStatus }) => paymentStatus === 'paid'));
});

test('completed unpaid sessions stay pending and failed or expired events cannot overwrite paid', async () => {
  const harness = createHarness();

  await harness.deliver('checkout.session.completed', { payment_status: 'unpaid' });
  assert.equal(harness.payment.status, 'pending');

  await harness.deliver('checkout.session.async_payment_failed', {
    payment_status: 'unpaid',
  });
  assert.equal(harness.payment.status, 'failed');
  assert.equal(harness.paymentIssueCalls.length, 1);
  assert.equal(harness.paymentIssueCalls[0][1], 'failed');

  await harness.deliver('checkout.session.expired', { status: 'expired' });
  assert.equal(harness.payment.status, 'failed');

  await harness.deliver('checkout.session.async_payment_succeeded');
  assert.equal(harness.payment.status, 'paid');
  assert.equal(harness.booking.paymentStatus, 'paid');
  assert.equal(harness.paymentIssueCalls.length, 1);

  await harness.deliver('checkout.session.async_payment_failed', {
    payment_status: 'unpaid',
  });
  await harness.deliver('checkout.session.expired', { status: 'expired' });
  assert.equal(harness.payment.status, 'paid');
  assert.equal(harness.booking.paymentStatus, 'paid');
});

test('webhook verification rejects amount, currency, booking, and signature mismatches', async () => {
  for (const changes of [
    { amount_total: 12526 },
    { currency: 'usd' },
    { client_reference_id: '64b64c0f9f1f1f1f1f1f3333' },
    { metadata: { bookingId, paymentId: 'another-payment' } },
    {
      metadata: {
        bookingId,
        paymentId,
        customerId: 'another-customer',
        managerId: 'manager-1',
      },
    },
  ]) {
    const harness = createHarness();
    await assert.rejects(
      harness.deliver('checkout.session.completed', changes),
      (error) => error.statusCode === 400 && error.code === 'PAYMENT_SESSION_MISMATCH',
    );
    assert.equal(harness.payment.status, 'pending');
    assert.equal(harness.booking.paymentStatus, 'due');
  }

  const invalidSignature = createHarness();
  await assert.rejects(
    invalidSignature.deliver(
      'checkout.session.completed',
      {},
      't=1,v1=invalid',
    ),
    (error) => error.statusCode === 400 && error.code === 'INVALID_STRIPE_SIGNATURE',
  );
});
