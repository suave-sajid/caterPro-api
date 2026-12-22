import assert from 'node:assert/strict';
import Stripe from 'stripe';
import test from 'node:test';
import { createPaymentService } from '../src/modules/payments/payment.service.js';

const paymentId = '64b64c0f9f1f1f1f1f1f2222';
const bookingId = '64b64c0f9f1f1f1f1f1f3333';
const paymentIntentId = 'pi_test_123';
const webhookSecret = 'whsec_refund_test';
const stripe = new Stripe('sk_test_example');

function createHarness({
  paymentChanges = {},
  stripeRefund = async () => ({ id: 're_test_123', status: 'pending' }),
} = {}) {
  const payment = {
    _id: paymentId,
    bookingId,
    customerId: 'customer-1',
    managerId: 'manager-1',
    amount: 12525,
    currency: 'bdt',
    status: 'paid',
    stripePaymentIntentId: paymentIntentId,
    ...paymentChanges,
  };
  const stripeCalls = [];
  const notifications = [];
  const payments = {
    async findById(id) {
      return id === paymentId ? { ...payment } : null;
    },
    async claimRefund(existingPayment, { reason, adminId, requestId, requestedAt }) {
      if (
        payment._id !== String(existingPayment._id)
        || payment.status !== 'paid'
        || ['pending', 'succeeded'].includes(payment.refundStatus)
      ) return null;
      Object.assign(payment, {
        refundAmount: payment.amount,
        refundReason: reason,
        refundStatus: 'pending',
        refundRequestedBy: adminId,
        refundRequestedAt: requestedAt,
        refundRequestId: requestId,
        stripeRefundId: undefined,
        refundedAt: undefined,
      });
      return { ...payment };
    },
    async saveStripeRefundId(id, requestId, refundId) {
      if (payment._id !== String(id) || payment.refundRequestId !== requestId) return null;
      payment.stripeRefundId = refundId;
      return { ...payment };
    },
    async markRefundRequestFailed(id, requestId) {
      if (
        payment._id !== String(id)
        || payment.refundRequestId !== requestId
        || payment.refundStatus !== 'pending'
      ) return null;
      payment.refundStatus = 'failed';
      return { ...payment };
    },
    async findRefundForWebhook({ stripeRefundId, paymentId: eventPaymentId, requestId }) {
      if (stripeRefundId && payment.stripeRefundId === stripeRefundId) return { ...payment };
      if (
        eventPaymentId === payment._id
        && requestId === payment.refundRequestId
      ) return { ...payment };
      return null;
    },
    async applyRefundWebhook({
      paymentId: eventPaymentId,
      requestId,
      stripeRefundId,
      paymentIntentId: eventPaymentIntentId,
      status,
      refundedAt,
    }) {
      if (
        payment._id !== String(eventPaymentId)
        || payment.refundRequestId !== requestId
        || payment.stripePaymentIntentId !== eventPaymentIntentId
        || payment.refundStatus === 'succeeded'
        || (status === 'pending' && payment.refundStatus !== 'pending')
      ) return null;
      payment.stripeRefundId = stripeRefundId;
      payment.refundStatus = status;
      if (status === 'succeeded') {
        payment.status = 'refunded';
        payment.refundedAt = refundedAt;
      }
      return { ...payment };
    },
  };
  const notificationService = {
    async notifyRefundInitiated(value) {
      notifications.push(['initiated', value]);
    },
    async notifyRefundCompleted(value) {
      notifications.push(['completed', value]);
    },
    async notifyRefundFailed(value) {
      notifications.push(['failed', value]);
    },
  };
  const service = createPaymentService({
    payments,
    notifications: notificationService,
    logger: { error() {} },
    stripeClientFactory: () => ({
      refunds: {
        async create(params, options) {
          stripeCalls.push([params, options]);
          return stripeRefund(params, options);
        },
      },
      webhooks: stripe.webhooks,
    }),
    webhookSecret,
  });
  return { service, payment, stripeCalls, notifications };
}

function signedRefundEvent(type, refund) {
  const payload = JSON.stringify({
    id: 'evt_refund_test',
    object: 'event',
    api_version: '2025-03-31.basil',
    created: Math.floor(Date.now() / 1000),
    data: { object: { object: 'refund', ...refund } },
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

async function deliverRefund(harness, type, changes = {}) {
  const signed = signedRefundEvent(type, {
    id: 're_test_123',
    amount: 12525,
    currency: 'bdt',
    payment_intent: paymentIntentId,
    status: type === 'refund.failed' ? 'failed' : 'pending',
    metadata: {
      paymentId,
      refundRequestId: harness.payment.refundRequestId,
    },
    ...changes,
  });
  return harness.service.handleWebhook(signed.body, signed.signature);
}

test('full refund uses stored payment amount, reason, and Stripe idempotency', async () => {
  const harness = createHarness();

  const result = await harness.service.requestRefund(
    paymentId,
    'requested_by_customer',
    'admin-1',
  );

  assert.deepEqual(harness.stripeCalls[0][0], {
    payment_intent: paymentIntentId,
    reason: 'requested_by_customer',
    metadata: {
      paymentId,
      refundRequestId: harness.payment.refundRequestId,
    },
  });
  assert.equal(harness.stripeCalls[0][0].amount, undefined);
  assert.equal(harness.stripeCalls[0][1].idempotencyKey, `caterpro-refund-${paymentId}-${harness.payment.refundRequestId}`);
  assert.equal(harness.payment.refundAmount, 12525);
  assert.equal(harness.payment.refundStatus, 'pending');
  assert.equal(harness.payment.status, 'paid');
  assert.deepEqual(result, {
    paymentId,
    stripeRefundId: 're_test_123',
    refundAmount: 125.25,
    refundReason: 'requested_by_customer',
    refundStatus: 'pending',
  });
  assert.deepEqual(harness.notifications.map(([type]) => type), ['initiated']);
});

test('refunds reject unpaid, missing-intent, pending, and completed payments', async () => {
  const unpaid = createHarness({ paymentChanges: { status: 'pending' } });
  await assert.rejects(
    unpaid.service.requestRefund(paymentId, 'duplicate', 'admin-1'),
    (error) => error.code === 'REFUND_NOT_ELIGIBLE',
  );

  const noIntent = createHarness({
    paymentChanges: { stripePaymentIntentId: undefined },
  });
  await assert.rejects(
    noIntent.service.requestRefund(paymentId, 'duplicate', 'admin-1'),
    (error) => error.code === 'REFUND_NOT_ELIGIBLE',
  );

  for (const refundStatus of ['pending', 'succeeded']) {
    const duplicate = createHarness({ paymentChanges: { refundStatus } });
    await assert.rejects(
      duplicate.service.requestRefund(paymentId, 'duplicate', 'admin-1'),
      (error) => error.code === (
        refundStatus === 'pending'
          ? 'REFUND_ALREADY_PENDING'
          : 'REFUND_ALREADY_COMPLETED'
      ),
    );
  }
});

test('concurrent refund requests create one Stripe refund', async () => {
  const harness = createHarness({
    stripeRefund: async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { id: 're_test_123', status: 'pending' };
    },
  });

  const outcomes = await Promise.allSettled([
    harness.service.requestRefund(paymentId, 'duplicate', 'admin-1'),
    harness.service.requestRefund(paymentId, 'duplicate', 'admin-2'),
  ]);

  assert.equal(harness.stripeCalls.length, 1);
  assert.equal(outcomes.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter(
    ({ status, reason }) => status === 'rejected' && reason.code === 'REFUND_ALREADY_PENDING',
  ).length, 1);
});

test('Stripe failures record a failed refund and notify the customer', async () => {
  const harness = createHarness({
    stripeRefund: async () => {
      throw new Error('Stripe API error');
    },
  });

  await assert.rejects(
    harness.service.requestRefund(paymentId, 'fraudulent', 'admin-1'),
    (error) => error.statusCode === 502 && error.code === 'STRIPE_REFUND_API_ERROR',
  );
  assert.equal(harness.payment.refundStatus, 'failed');
  assert.equal(harness.payment.status, 'paid');
  assert.deepEqual(harness.notifications.map(([type]) => type), ['initiated', 'failed']);
  await assert.rejects(
    harness.service.requestRefund(paymentId, 'fraudulent', 'admin-1'),
    (error) => error.statusCode === 409 && error.code === 'REFUND_REVIEW_REQUIRED',
  );
  assert.equal(harness.stripeCalls.length, 1);
});

test('signed refund webhooks confirm success once and ignore duplicate or stale events', async () => {
  const harness = createHarness();
  await harness.service.requestRefund(paymentId, 'requested_by_customer', 'admin-1');

  const first = await deliverRefund(harness, 'refund.updated', { status: 'succeeded' });
  const duplicate = await deliverRefund(harness, 'refund.updated', { status: 'succeeded' });
  const staleFailure = await deliverRefund(harness, 'refund.failed', { status: 'failed' });
  const stalePending = await deliverRefund(harness, 'refund.created', { status: 'pending' });

  assert.deepEqual(first, { received: true, processed: true });
  assert.deepEqual(duplicate, { received: true, processed: false });
  assert.deepEqual(staleFailure, { received: true, processed: false });
  assert.deepEqual(stalePending, { received: true, processed: false });
  assert.equal(harness.payment.status, 'refunded');
  assert.equal(harness.payment.refundStatus, 'succeeded');
  assert.ok(harness.payment.refundedAt instanceof Date);
  assert.deepEqual(harness.notifications.map(([type]) => type), ['initiated', 'completed']);
});

test('a pending refund webhook can persist Stripe identity before the API response returns', async () => {
  let signalStarted;
  let releaseCreate;
  const started = new Promise((resolve) => { signalStarted = resolve; });
  const blocked = new Promise((resolve) => { releaseCreate = resolve; });
  const harness = createHarness({
    stripeRefund: async () => {
      signalStarted();
      await blocked;
      return { id: 're_test_123', status: 'pending' };
    },
  });

  const request = harness.service.requestRefund(
    paymentId,
    'requested_by_customer',
    'admin-1',
  );
  await started;
  const pendingEvent = await deliverRefund(harness, 'refund.created', { status: 'pending' });
  assert.deepEqual(pendingEvent, { received: true, processed: true });
  assert.equal(harness.payment.stripeRefundId, 're_test_123');
  assert.equal(harness.payment.status, 'paid');
  assert.equal(harness.payment.refundStatus, 'pending');
  releaseCreate();
  await request;
});

test('a successful refund webhook racing the Stripe response is not overwritten or reported as an error', async () => {
  let signalStarted;
  let releaseCreate;
  const started = new Promise((resolve) => { signalStarted = resolve; });
  const blocked = new Promise((resolve) => { releaseCreate = resolve; });
  const harness = createHarness({
    stripeRefund: async () => {
      signalStarted();
      await blocked;
      return { id: 're_test_123', status: 'pending' };
    },
  });

  const request = harness.service.requestRefund(
    paymentId,
    'requested_by_customer',
    'admin-1',
  );
  await started;
  const completedEvent = await deliverRefund(
    harness,
    'refund.updated',
    { status: 'succeeded' },
  );
  assert.deepEqual(completedEvent, { received: true, processed: true });
  releaseCreate();
  const result = await request;
  assert.equal(result.refundStatus, 'succeeded');
  assert.equal(harness.payment.status, 'refunded');
  assert.deepEqual(harness.notifications.map(([type]) => type), ['initiated', 'completed']);
});

test('failed refund webhooks retain paid status and partial refunds are ignored', async () => {
  const failed = createHarness();
  await failed.service.requestRefund(paymentId, 'duplicate', 'admin-1');
  const failure = await deliverRefund(failed, 'refund.failed', { status: 'failed' });
  const stalePending = await deliverRefund(failed, 'refund.created', { status: 'pending' });
  assert.deepEqual(failure, { received: true, processed: true });
  assert.deepEqual(stalePending, { received: true, processed: false });
  assert.equal(failed.payment.status, 'paid');
  assert.equal(failed.payment.refundStatus, 'failed');
  assert.deepEqual(failed.notifications.map(([type]) => type), ['initiated', 'failed']);

  const partial = createHarness();
  await partial.service.requestRefund(paymentId, 'duplicate', 'admin-1');
  const result = await deliverRefund(partial, 'refund.updated', { amount: 1000 });
  assert.deepEqual(result, { received: true, processed: false });
  assert.equal(partial.payment.status, 'paid');
  assert.equal(partial.payment.refundStatus, 'pending');
});
