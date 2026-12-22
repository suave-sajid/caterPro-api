import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildManagerPaymentDetailsPipeline,
  buildManagerPaymentListPipeline,
  buildManagerPaymentSummaryPipeline,
  buildManagerPendingPaymentSummaryPipeline,
  buildManagerPendingPaymentsPipeline,
  createManagerPaymentRepository,
} from '../src/modules/manager/manager-payment.repository.js';

const managerId = 'manager-1';

test('manager payment history pipeline scopes records and supports filters and pagination', () => {
  const filters = {
    page: 2,
    limit: 5,
    status: 'paid',
    paymentDateFrom: new Date('2026-01-01T00:00:00.000Z'),
    paymentDateTo: new Date('2026-01-31T23:59:59.999Z'),
    search: 'Taylor',
  };
  const pipeline = buildManagerPaymentListPipeline(managerId, filters, {
    bookingCollectionName: 'bookings',
    userCollectionName: 'user',
  });

  assert.deepEqual(pipeline[0], {
    $match: { managerId, status: 'paid' },
  });
  const bookingLookup = pipeline.find((stage) => stage.$lookup?.from === 'bookings');
  assert.ok(bookingLookup);
  assert.ok(
    JSON.stringify(bookingLookup).includes('"$eq":["$managerId","manager-1"]'),
  );
  const dateMatch = pipeline.find((stage) => stage.$match?.paymentDate);
  assert.deepEqual(dateMatch.$match.paymentDate, {
    $gte: filters.paymentDateFrom,
    $lte: filters.paymentDateTo,
  });
  const searchMatch = pipeline.find((stage) => stage.$match?.$or);
  assert.ok(searchMatch.$match.$or.some((condition) => condition.customerName));
  const facet = pipeline.at(-1).$facet;
  assert.equal(facet.items[1].$skip, 5);
  assert.equal(facet.items[2].$limit, 5);
  assert.deepEqual(facet.items.at(-1).$project.paymentStatus, '$status');
  assert.deepEqual(facet.items.at(-1).$project.transactionId, {
    $ifNull: ['$stripePaymentIntentId', null],
  });
});

test('revenue pipelines include only paid payments and eligible unpaid completed bookings', () => {
  const paidPipeline = buildManagerPaymentSummaryPipeline(managerId, {
    bookingCollectionName: 'bookings',
    now: new Date('2026-03-15T12:00:00.000Z'),
  });
  assert.deepEqual(paidPipeline[0], {
    $match: {
      managerId,
      status: 'paid',
      refundStatus: { $ne: 'succeeded' },
    },
  });
  assert.deepEqual(paidPipeline.find((stage) => stage.$match?.['booking.bookingStatus']), {
    $match: { 'booking.bookingStatus': 'completed' },
  });
  const paymentFacets = paidPipeline.find((stage) => stage.$facet).$facet;
  assert.deepEqual(paymentFacets.summary[0].$group, {
    _id: null,
    totalReceivedPaisa: { $sum: '$amount' },
    totalSuccessfulPayments: { $sum: 1 },
  });
  assert.deepEqual(paymentFacets.monthlyRevenue[0].$match, {
    paymentDate: {
      $gte: new Date('2025-04-01T00:00:00.000Z'),
      $lt: new Date('2026-04-01T00:00:00.000Z'),
    },
  });
  assert.equal(
    paymentFacets.monthlyRevenue[1].$group._id.$dateToString.date,
    '$paymentDate',
  );
  assert.equal(
    paymentFacets.monthlyRevenue[1].$group.revenuePaisa.$sum,
    '$amount',
  );

  const pendingPipeline = buildManagerPendingPaymentSummaryPipeline(managerId, {
    paymentCollectionName: 'payments',
  });
  assert.deepEqual(pendingPipeline[0], {
    $match: {
      managerId,
      bookingStatus: 'completed',
      paymentStatus: 'due',
    },
  });
  assert.deepEqual(pendingPipeline[2], {
    $match: { 'verifiedPayments.0': { $exists: false } },
  });
});

test('pending payment and details pipelines keep booking and package ownership scoped', () => {
  const pendingPipeline = buildManagerPendingPaymentsPipeline(
    managerId,
    { page: 1, limit: 10 },
    {
      paymentCollectionName: 'payments',
      packageCollectionName: 'cateringpackages',
      userCollectionName: 'user',
    },
  );
  assert.deepEqual(pendingPipeline[0], {
    $match: {
      managerId,
      bookingStatus: 'completed',
      paymentStatus: 'due',
    },
  });
  const packageLookup = pendingPipeline.find(
    (stage) => stage.$lookup?.from === 'cateringpackages',
  );
  assert.ok(packageLookup);
  assert.ok(JSON.stringify(packageLookup).includes('"$eq":["$managerId","manager-1"]'));
  assert.deepEqual(packageLookup.$lookup.let, { packageId: '$packageId' });
  const pendingCustomerLookup = pendingPipeline.find(
    (stage) => stage.$lookup?.from === 'user',
  );
  assert.deepEqual(pendingCustomerLookup.$lookup.let, {
    customerId: '$customerId',
  });

  const detailsPipeline = buildManagerPaymentDetailsPipeline(
    '64b64c0f9f1f1f1f1f1f2222',
    managerId,
    {
      bookingCollectionName: 'bookings',
      packageCollectionName: 'cateringpackages',
      userCollectionName: 'user',
    },
  );
  assert.equal(detailsPipeline[0].$match.managerId, managerId);
  assert.equal(detailsPipeline[0].$match._id.toString(), '64b64c0f9f1f1f1f1f1f2222');
});

test('manager payment repository returns BDT amounts, zero-filled monthly revenue, and pagination', async () => {
  const now = new Date('2026-03-15T12:00:00.000Z');
  const payments = {
    collection: { name: 'payments' },
    async aggregate(pipeline) {
      if (pipeline.some((stage) => stage.$facet?.summary)) {
        return [{
          summary: [{
            totalReceivedPaisa: 12345,
            totalSuccessfulPayments: 2,
          }],
          monthlyRevenue: [{ month: '2026-03', revenuePaisa: 12345 }],
        }];
      }
      return [{
        items: [{
          paymentId: 'payment-1',
          amount: 125.25,
          currency: 'BDT',
          paymentStatus: 'paid',
        }],
        total: [{ count: 1 }],
      }];
    },
  };
  const bookings = {
    collection: { name: 'bookings' },
    async aggregate(pipeline) {
      if (pipeline.some((stage) => stage.$group?.totalPendingPayments)) {
        return [{
          totalPendingPayments: 3,
          totalOutstandingPaisa: 45000,
        }];
      }
      return [{ items: [], total: [] }];
    },
  };
  const packages = { collection: { name: 'cateringpackages' } };
  const repository = createManagerPaymentRepository({
    payments,
    bookings,
    packages,
  });

  const summary = await repository.summary(managerId, now);
  assert.deepEqual(summary, {
    totalReceivedRevenue: 123.45,
    totalSuccessfulPayments: 2,
    totalPendingPayments: 3,
    totalOutstandingAmount: 450,
    monthlyRevenue: Array.from({ length: 12 }, (_, index) => {
      const month = new Date(Date.UTC(2025, 3 + index, 1))
        .toISOString()
        .slice(0, 7);
      return {
        month,
        revenue: month === '2026-03' ? 123.45 : 0,
      };
    }),
    currency: 'BDT',
  });
  assert.deepEqual(await repository.listPayments(managerId, { page: 2, limit: 5 }), {
    items: [{
      paymentId: 'payment-1',
      amount: 125.25,
      currency: 'BDT',
      paymentStatus: 'paid',
    }],
    pagination: {
      totalCount: 1,
      currentPage: 2,
      totalPages: 1,
      pageSize: 5,
    },
  });
  assert.deepEqual(await repository.listPendingPayments(
    managerId,
    { page: 1, limit: 10 },
  ), {
    items: [],
    pagination: {
      totalCount: 0,
      currentPage: 1,
      totalPages: 0,
      pageSize: 10,
    },
  });
});

test('payment query builders require the authenticated manager ID', () => {
  assert.throws(
    () => buildManagerPaymentListPipeline('', { page: 1, limit: 10 }),
    /A manager ID is required/,
  );
});
