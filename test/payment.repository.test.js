import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCustomerPaymentDetailsPipeline,
  buildCustomerPaymentListPipeline,
  buildLatestCustomerBookingPaymentPipeline,
  createPaymentRepository,
} from '../src/modules/payments/payment.repository.js';

const customerId = 'customer-1';
const paymentId = '64b64c0f9f1f1f1f1f1f2222';
const bookingId = '64b64c0f9f1f1f1f1f1f3333';

test('customer payment history pipeline scopes to the owner and validates related booking ownership', () => {
  const filters = {
    page: 2,
    limit: 5,
    status: 'paid',
    search: 'Garden',
    paymentDateFrom: new Date('2026-01-01T00:00:00.000Z'),
    paymentDateTo: new Date('2026-01-31T23:59:59.999Z'),
  };
  const pipeline = buildCustomerPaymentListPipeline(customerId, filters, {
    bookingCollectionName: 'bookings',
    packageCollectionName: 'cateringpackages',
  });

  assert.deepEqual(pipeline[0], {
    $match: { customerId, status: 'paid' },
  });
  const bookingLookup = pipeline.find((stage) => stage.$lookup?.from === 'bookings');
  assert.ok(bookingLookup);
  assert.ok(JSON.stringify(bookingLookup).includes('"$eq":["$customerId","$$customerId"]'));
  assert.ok(JSON.stringify(bookingLookup).includes('"$eq":["$managerId","$$managerId"]'));
  assert.equal(pipeline.at(-1).$facet.items[1].$skip, 5);
  assert.equal(pipeline.at(-1).$facet.items[2].$limit, 5);
  const dateFilter = pipeline.find((stage) => stage.$match?.paymentDate);
  assert.deepEqual(dateFilter.$match.paymentDate, {
    $gte: filters.paymentDateFrom,
    $lte: filters.paymentDateTo,
  });
  const projected = pipeline.at(-1).$facet.items.at(-1).$project;
  assert.equal(projected.paymentStatus, '$status');
  assert.equal(projected.stripeSessionId, undefined);
  assert.equal(projected.transactionId, 1);
});

test('customer payment details and booking status queries are owner-scoped', () => {
  const details = buildCustomerPaymentDetailsPipeline(paymentId, customerId, {
    bookingCollectionName: 'bookings',
    packageCollectionName: 'cateringpackages',
  });
  assert.equal(details[0].$match.customerId, customerId);
  assert.equal(details[0].$match._id.toString(), paymentId);

  const latest = buildLatestCustomerBookingPaymentPipeline(
    bookingId,
    customerId,
    {
      bookingCollectionName: 'bookings',
      packageCollectionName: 'cateringpackages',
    },
  );
  assert.deepEqual(latest[0].$match, { bookingId, customerId });
  assert.deepEqual(latest[1], { $sort: { createdAt: -1, _id: -1 } });
  assert.deepEqual(latest[2], { $limit: 1 });
});

test('customer payment repository returns empty pages and not-found details safely', async () => {
  const paymentModel = {
    collection: { name: 'payments' },
    async aggregate() {
      return [];
    },
  };
  const repository = createPaymentRepository({
    paymentModel,
    bookingModel: { collection: { name: 'bookings' } },
    packageModel: { collection: { name: 'cateringpackages' } },
  });

  assert.deepEqual(await repository.listForCustomer(
    customerId,
    { page: 1, limit: 20 },
  ), {
    items: [],
    pagination: {
      totalCount: 0,
      currentPage: 1,
      totalPages: 0,
      pageSize: 20,
    },
  });
  assert.equal(await repository.findForCustomer(paymentId, customerId), null);
  assert.equal(await repository.findLatestForBooking(bookingId, customerId), null);
});

test('paid payment updates persist the transaction ID and payment method', async () => {
  const paidAt = new Date('2026-12-21T00:00:00.000Z');
  let update;
  const paymentModel = {
    findOneAndUpdate(...args) {
      update = args;
      return { lean: async () => ({}) };
    },
  };
  const repository = createPaymentRepository({ paymentModel });

  await repository.markPaidForSession('cs_test_123', paidAt, 'pi_test_123', 'card');

  assert.deepEqual(update[0], {
    stripeSessionId: 'cs_test_123',
    status: { $in: ['pending', 'failed', 'cancelled'] },
  });
  assert.deepEqual(update[1].$set, {
    status: 'paid',
    paidAt,
    stripePaymentIntentId: 'pi_test_123',
    paymentMethod: 'card',
  });
});
