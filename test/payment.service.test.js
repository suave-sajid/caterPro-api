import assert from 'node:assert/strict';
import test from 'node:test';
import { createPaymentService } from '../src/modules/payments/payment.service.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';
const successUrl = 'https://caterpro.example/payment/success';
const cancelUrl = 'https://caterpro.example/payment/cancel';

function createHarness({
  booking: bookingChanges = {},
  successfulPayment = null,
  initialPayment = null,
  latestPayment = null,
  customerPayment = null,
  customerPaymentList = { items: [], pagination: { totalCount: 0 } },
  retrievedSessions = {},
  stripeCreate = async () => null,
  successUrl = 'https://caterpro.example/payment/success',
  cancelUrl = 'https://caterpro.example/payment/cancel',
} = {}) {
  const calls = [];
  const booking = {
    _id: bookingId,
    customerId: 'customer-1',
    managerId: 'manager-1',
    totalPrice: 125.25,
    bookingStatus: 'completed',
    paymentStatus: 'due',
    ...bookingChanges,
  };
  let pending = initialPayment ? { ...initialPayment } : null;
  const sessionsByIdempotencyKey = new Map();
  let stripeSessionCreations = 0;

  const bookings = {
    async findForCustomer(id, customerId) {
      calls.push(['findForCustomer', id, customerId]);
      return id === bookingId && customerId === booking.customerId
        ? { ...booking }
        : null;
    },
  };
  const payments = {
    async findSuccessfulForBooking(id) {
      calls.push(['findSuccessfulForBooking', id]);
      return successfulPayment;
    },
    async findPendingForBooking(id) {
      calls.push(['findPendingForBooking', id]);
      return id === booking._id && pending?.status === 'pending'
        ? { ...pending }
        : null;
    },
    async listForCustomer(id, query) {
      calls.push(['listForCustomer', id, query]);
      return customerPaymentList;
    },
    async findForCustomer(id, customerId) {
      calls.push(['findPaymentForCustomer', id, customerId]);
      return customerId === booking.customerId && id === 'payment-1'
        ? customerPayment
        : null;
    },
    async findLatestForBooking(id, customerId) {
      calls.push(['findLatestForBooking', id, customerId]);
      return id === booking._id && customerId === booking.customerId
        ? latestPayment
        : null;
    },
    async create(data) {
      calls.push(['createPayment', data]);
      if (pending?.status === 'pending') {
        const error = new Error('duplicate key');
        error.code = 11000;
        throw error;
      }
      pending = { _id: 'payment-1', ...data };
      return { ...pending };
    },
    async setStripeSession(id, stripeSessionId) {
      calls.push(['setStripeSession', id, stripeSessionId]);
      if (!pending || pending._id !== id || pending.status !== 'pending') return null;
      pending.stripeSessionId = stripeSessionId;
      return { ...pending };
    },
    async cancelPending(id) {
      calls.push(['cancelPending', id]);
      if (!pending || pending._id !== id || pending.status !== 'pending') return null;
      pending.status = 'cancelled';
      return { ...pending };
    },
  };
  const stripe = {
    checkout: {
      sessions: {
        async create(params, options) {
          calls.push(['stripeCreate', params, options]);
          if (!sessionsByIdempotencyKey.has(options.idempotencyKey)) {
            stripeSessionCreations += 1;
            const session = await stripeCreate(params, options) || {
              id: `cs_test_${stripeSessionCreations}`,
              url: `https://checkout.stripe.test/${stripeSessionCreations}`,
              status: 'open',
            };
            sessionsByIdempotencyKey.set(options.idempotencyKey, session);
          }
          return sessionsByIdempotencyKey.get(options.idempotencyKey);
        },
        async retrieve(id) {
          calls.push(['stripeRetrieve', id]);
          return retrievedSessions[id] ?? [...sessionsByIdempotencyKey.values()].find(
            (session) => session.id === id,
          );
        },
      },
    },
  };
  const service = createPaymentService({
    bookings,
    payments,
    stripeClientFactory: () => stripe,
    successUrl,
    cancelUrl,
  });

  return {
    service,
    calls,
    get pending() {
      return pending;
    },
    get stripeSessionCreations() {
      return stripeSessionCreations;
    },
  };
}

test('checkout uses the completed booking total and reuses a single concurrent session', async () => {
  const harness = createHarness();
  const results = await Promise.all([
    harness.service.createCheckoutSession(bookingId, 'customer-1'),
    harness.service.createCheckoutSession(bookingId, 'customer-1'),
  ]);

  assert.equal(results[0].checkoutUrl, results[1].checkoutUrl);
  assert.equal(harness.stripeSessionCreations, 1);
  assert.equal(harness.pending.amount, 12525);
  assert.equal(harness.pending.currency, 'bdt');

  const stripeCreate = harness.calls.find(([method]) => method === 'stripeCreate');
  const [params, options] = stripeCreate.slice(1);
  assert.equal(params.line_items[0].price_data.currency, 'bdt');
  assert.equal(params.line_items[0].price_data.unit_amount, 12525);
  assert.equal(params.success_url, successUrl);
  assert.equal(params.cancel_url, cancelUrl);
  assert.equal(params.metadata.bookingId, bookingId);
  assert.equal(options.idempotencyKey, 'caterpro-checkout-payment-1');

  const retry = await harness.service.createCheckoutSession(bookingId, 'customer-1');
  assert.equal(retry.checkoutUrl, results[0].checkoutUrl);
  assert.equal(harness.stripeSessionCreations, 1);
});

test('checkout rejects bookings not owned by the customer or not completed', async () => {
  const notOwned = createHarness();
  await assert.rejects(
    notOwned.service.createCheckoutSession(bookingId, 'another-customer'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );

  const incomplete = createHarness({ booking: { bookingStatus: 'confirmed' } });
  await assert.rejects(
    incomplete.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'BOOKING_NOT_COMPLETED',
  );

  const cancelled = createHarness({
    booking: { bookingStatus: 'cancelled' },
  });
  await assert.rejects(
    cancelled.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'BOOKING_CANCELLED',
  );

  const notEligible = createHarness({
    booking: { paymentStatus: 'not_due' },
  });
  await assert.rejects(
    notEligible.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'BOOKING_PAYMENT_NOT_DUE',
  );
});

test('checkout rejects missing redirect URLs before creating a Stripe session', async () => {
  const harness = createHarness({ successUrl: null, cancelUrl: null });

  await assert.rejects(
    harness.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => (
      error.statusCode === 503
      && error.code === 'STRIPE_NOT_CONFIGURED'
      && error.message === 'Stripe Checkout redirect URLs are not configured.'
    ),
  );
  assert.equal(harness.stripeSessionCreations, 0);
});

test('checkout rejects previously paid bookings and invalid database amounts', async () => {
  const paid = createHarness({
    booking: { paymentStatus: 'paid' },
  });
  await assert.rejects(
    paid.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'PAYMENT_ALREADY_COMPLETED',
  );

  const recordedPayment = createHarness({
    successfulPayment: { _id: 'payment-paid' },
  });
  await assert.rejects(
    recordedPayment.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'PAYMENT_ALREADY_COMPLETED',
  );

  const invalidAmount = createHarness({ booking: { totalPrice: 0.001 } });
  await assert.rejects(
    invalidAmount.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_AMOUNT',
  );
});

test('checkout cancels expired sessions and allows a new attempt after failure', async () => {
  const expired = createHarness({
    initialPayment: {
      _id: 'payment-expired',
      status: 'pending',
      stripeSessionId: 'cs_expired',
      amount: 12525,
    },
    retrievedSessions: {
      cs_expired: { id: 'cs_expired', status: 'expired' },
    },
  });
  const renewed = await expired.service.createCheckoutSession(
    bookingId,
    'customer-1',
  );
  assert.equal(renewed.checkoutUrl, 'https://checkout.stripe.test/1');
  assert.ok(expired.calls.some(
    ([method, paymentId]) => method === 'cancelPending' && paymentId === 'payment-expired',
  ));
  assert.equal(expired.pending.stripeSessionId, 'cs_test_1');

  const failed = createHarness({
    initialPayment: {
      _id: 'payment-failed',
      status: 'failed',
      amount: 12525,
    },
  });
  const retried = await failed.service.createCheckoutSession(bookingId, 'customer-1');
  assert.equal(retried.checkoutUrl, 'https://checkout.stripe.test/1');
  assert.equal(failed.pending.status, 'pending');
  assert.equal(failed.stripeSessionCreations, 1);
});

test('Stripe API failures return a safe gateway error', async () => {
  const harness = createHarness({
    stripeCreate: async () => {
      throw new Error('sensitive provider details');
    },
  });

  await assert.rejects(
    harness.service.createCheckoutSession(bookingId, 'customer-1'),
    (error) => (
      error.statusCode === 502
      && error.code === 'STRIPE_API_ERROR'
      && !error.message.includes('sensitive provider details')
    ),
  );
});

test('customer payment history and details are scoped to the authenticated customer', async () => {
  const result = {
    items: [{ paymentId: 'payment-1' }],
    pagination: { totalCount: 1, currentPage: 1, totalPages: 1, pageSize: 10 },
  };
  const harness = createHarness({
    customerPaymentList: result,
    customerPayment: { paymentId: 'payment-1' },
  });
  const query = { page: 1, limit: 10 };

  assert.deepEqual(
    await harness.service.listCustomerPayments(query, 'customer-1'),
    result,
  );
  assert.deepEqual(
    await harness.service.getCustomerPayment('payment-1', 'customer-1'),
    { paymentId: 'payment-1' },
  );
  await assert.rejects(
    harness.service.getCustomerPayment('payment-1', 'another-customer'),
    (error) => error.statusCode === 404 && error.code === 'PAYMENT_NOT_FOUND',
  );
  assert.ok(harness.calls.some(
    ([method, customerId]) => method === 'listForCustomer' && customerId === 'customer-1',
  ));
});

test('booking payment status reports eligibility and honors a verified payment record', async () => {
  const eligible = createHarness();
  const eligibleStatus = await eligible.service.getBookingPaymentStatus(
    bookingId,
    'customer-1',
  );
  assert.equal(eligibleStatus.eligibleForPayment, true);

  const harness = createHarness({
    latestPayment: {
      paymentId: 'payment-1',
      paymentStatus: 'paid',
    },
  });

  assert.deepEqual(
    await harness.service.getBookingPaymentStatus(bookingId, 'customer-1'),
    {
      bookingId,
      bookingStatus: 'completed',
      paymentStatus: 'paid',
      eligibleForPayment: false,
      latestPayment: {
        paymentId: 'payment-1',
        paymentStatus: 'paid',
      },
    },
  );

  const cancelled = createHarness({
    booking: { bookingStatus: 'cancelled' },
  });
  const status = await cancelled.service.getBookingPaymentStatus(
    bookingId,
    'customer-1',
  );
  assert.equal(status.eligibleForPayment, false);

  await assert.rejects(
    cancelled.service.getBookingPaymentStatus(bookingId, 'another-customer'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );
});
