import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBookingStatusDistributionPipeline,
  buildDashboardBookingPipeline,
  buildMonthlyBookingsPipeline,
  buildMonthlyVerifiedRevenuePipeline,
  buildOverviewBookingPipeline,
  buildPopularPackagesPipeline,
  buildRoleCountsPipeline,
  buildTransactionSummaryPipeline,
  createAdminRepository,
} from '../src/modules/admin/admin.repository.js';

test('transaction summary counts only completed paid bookings as successful revenue', async () => {
  const expectedPipeline = buildTransactionSummaryPipeline();
  const repository = createAdminRepository({
    bookings: {
      async aggregate(pipeline) {
        assert.deepEqual(pipeline, expectedPipeline);
        return [{
          successfulPayments: [{ count: 3 }],
          verifiedRevenue: [{ total: 1275 }],
          pendingPayments: [{ count: 2 }],
        }];
      },
    },
  });

  assert.deepEqual(await repository.transactionSummary(), {
    totalSuccessfulPayments: 3,
    totalRevenue: 1275,
    pendingPayments: 2,
    failedPayments: null,
  });
  const successfulPayments = expectedPipeline[0].$facet.successfulPayments;
  assert.deepEqual(successfulPayments[2], {
    $match: {
      bookingStatus: 'completed',
      paymentStatus: 'paid',
      hasSuccessfulRefund: false,
    },
  });
  assert.deepEqual(expectedPipeline[0].$facet.verifiedRevenue[3], {
    $group: {
      _id: null,
      total: {
        $sum: { $max: [{ $subtract: ['$totalPrice', '$refundedAmount'] }, 0] },
      },
    },
  });
  assert.deepEqual(expectedPipeline[0].$facet.pendingPayments[0], {
    $match: { bookingStatus: 'completed', paymentStatus: 'due' },
  });
});

test('transaction summary returns zeros and leaves unsupported failed-payment tracking unavailable', async () => {
  const repository = createAdminRepository({
    bookings: { async aggregate() { return [{}]; } },
  });

  assert.deepEqual(await repository.transactionSummary(), {
    totalSuccessfulPayments: 0,
    totalRevenue: 0,
    pendingPayments: 0,
    failedPayments: null,
  });
});

test('dashboard aggregates counts, completed events, verified revenue, and due payments', async () => {
  const bookingPipeline = buildDashboardBookingPipeline();
  const rolePipeline = buildRoleCountsPipeline();
  const repository = createAdminRepository({
    bookings: {
      async aggregate(pipeline) {
        assert.deepEqual(pipeline, bookingPipeline);
        return [{
          totalBookings: [{ count: 40 }],
          completedEvents: [{ count: 12 }],
          verifiedRevenue: [{ total: 2500 }],
          completedBookingsAwaitingPayment: [{ count: 3 }],
        }];
      },
    },
    packages: {
      async countDocuments(filter) {
        assert.deepEqual(filter, {});
        return 8;
      },
    },
    getUserCollection() {
      return {
        aggregate(pipeline) {
          assert.deepEqual(pipeline, rolePipeline);
          return {
            async toArray() {
              return [{ _id: 'customers', count: 100 }, { _id: 'managers', count: 14 }];
            },
          };
        },
      };
    },
  });

  assert.deepEqual(await repository.dashboardSummary(), {
    totalCustomers: 100,
    totalCateringManagers: 14,
    totalPackages: 8,
    totalBookings: 40,
    completedEvents: 12,
    totalVerifiedRevenue: 2500,
    completedBookingsAwaitingPayment: 3,
  });
});

test('analytics pipelines group monthly activity, payment-confirmed revenue, statuses, and popular packages', () => {
  const monthlyBookings = buildMonthlyBookingsPipeline();
  assert.equal(monthlyBookings[0].$group._id.$dateToString.date, '$createdAt');

  const monthlyRevenue = buildMonthlyVerifiedRevenuePipeline();
  assert.deepEqual(monthlyRevenue[2].$match, {
    bookingStatus: 'completed',
    paymentStatus: 'paid',
  });
  assert.equal(monthlyRevenue[3].$group._id.$dateToString.date, '$eventDate');
  assert.deepEqual(monthlyRevenue[3].$group.revenue.$sum, {
    $max: [{ $subtract: ['$totalPrice', '$refundedAmount'] }, 0],
  });

  assert.equal(
    buildBookingStatusDistributionPipeline()[0].$group._id,
    '$bookingStatus',
  );
  assert.equal(buildPopularPackagesPipeline('cateringpackages')[2].$limit, 10);
  assert.equal(buildPopularPackagesPipeline('cateringpackages')[3].$lookup.from, 'cateringpackages');
});

test('analytics repository returns the four aggregation results', async () => {
  const repository = createAdminRepository({
    bookings: {
      async aggregate(pipeline) {
        if (pipeline.some((stage) => stage.$match?.paymentStatus === 'paid')) {
          return [{ month: '2026-01', revenue: 50 }];
        }
        if (pipeline[0].$group?._id === '$bookingStatus') return [{ status: 'pending', bookings: 2 }];
        if (pipeline.some((stage) => stage.$lookup)) return [{ packageName: 'Buffet', bookings: 3 }];
        return [{ month: '2026-01', bookings: 4 }];
      },
    },
    packages: {
      collection: { name: 'cateringpackages' },
    },
  });

  assert.deepEqual(await repository.analytics(), {
    monthlyBookings: [{ month: '2026-01', bookings: 4 }],
    monthlyVerifiedRevenue: [{ month: '2026-01', revenue: 50 }],
    bookingStatusDistribution: [{ status: 'pending', bookings: 2 }],
    mostPopularPackages: [{ packageName: 'Buffet', bookings: 3 }],
  });
});

test('overview pipeline groups only paid revenue in the last twelve event months', () => {
  const facets = buildOverviewBookingPipeline({
    now: new Date('2026-03-15T12:00:00.000Z'),
  })[0].$facet;

  assert.deepEqual(facets.monthlyRevenue[2].$match, {
    paymentStatus: 'paid',
    eventDate: {
      $gte: new Date('2025-04-01T00:00:00.000Z'),
      $lt: new Date('2026-04-01T00:00:00.000Z'),
    },
  });
  assert.deepEqual(facets.summary[2].$group.totalRevenue, {
    $sum: {
      $cond: [
        { $eq: ['$paymentStatus', 'paid'] },
        { $max: [{ $subtract: ['$totalPrice', '$refundedAmount'] }, 0] },
        0,
      ],
    },
  });
  assert.deepEqual(facets.recentBookings.slice(0, 2), [
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 8 },
  ]);
  assert.deepEqual(facets.popularPackages[0], {
    $match: { bookingStatus: { $nin: ['cancelled', 'rejected'] } },
  });
});

test('overview combines statistics, resolves zero-filled revenue months, and returns bookings', async () => {
  let bookingPipeline;
  const repository = createAdminRepository({
    bookings: {
      aggregate(pipeline) {
        bookingPipeline = pipeline;
        return Promise.resolve([{
          summary: [{
            totalBookings: 21,
            completedEvents: 8,
            totalRevenue: 72500,
            pendingPaymentCount: 2,
            pendingPaymentAmount: 18000,
          }],
          bookingStatusDistribution: [
            { status: 'completed', count: 8 },
            { status: 'pending', count: 13 },
          ],
          monthlyRevenue: [
            { month: '2025-04', revenue: 12500 },
            { month: '2026-03', revenue: 60000 },
          ],
          recentBookings: [{ bookingId: 'booking-1' }],
          pendingPaymentBookings: [{ bookingId: 'booking-2' }],
          popularPackages: [{ packageId: 'package-1', totalBookings: 5 }],
        }]);
      },
    },
    getUserCollection() {
      return {
        collectionName: 'user',
        aggregate() {
          return {
            toArray: async () => [
              { _id: 'customers', count: 34 },
              { _id: 'managers', count: 7 },
            ],
          };
        },
      };
    },
    packages: {
      collection: { name: 'cateringpackages' },
      countDocuments: async (filter) => {
        assert.deepEqual(filter, {});
        return 12;
      },
    },
  });

  const overview = await repository.overview(new Date('2026-03-15T12:00:00.000Z'));

  assert.equal(overview.totalCustomers, 34);
  assert.equal(overview.totalManagers, 7);
  assert.equal(overview.totalPackages, 12);
  assert.equal(overview.totalBookings, 21);
  assert.equal(overview.completedEvents, 8);
  assert.equal(overview.totalRevenue, 72500);
  assert.deepEqual(overview.pendingPayments, {
    count: 2,
    totalAmount: 18000,
    bookings: [{ bookingId: 'booking-2' }],
  });
  assert.deepEqual(overview.bookingStatusDistribution, [
    { status: 'completed', count: 8 },
    { status: 'pending', count: 13 },
  ]);
  assert.equal(overview.monthlyRevenue.length, 12);
  assert.deepEqual(overview.monthlyRevenue[0], { month: '2025-04', revenue: 12500 });
  assert.deepEqual(overview.monthlyRevenue[1], { month: '2025-05', revenue: 0 });
  assert.deepEqual(overview.monthlyRevenue[11], { month: '2026-03', revenue: 60000 });
  assert.deepEqual(overview.recentBookings, [{ bookingId: 'booking-1' }]);
  assert.deepEqual(overview.popularPackages, [
    { packageId: 'package-1', totalBookings: 5 },
  ]);
  assert.equal(bookingPipeline[0].$facet.monthlyRevenue[2].$match.paymentStatus, 'paid');
});

test('overview handles an empty database with zero counts and twelve zero-revenue months', async () => {
  const repository = createAdminRepository({
    bookings: {
      async aggregate() {
        return [{
          summary: [],
          bookingStatusDistribution: [],
          monthlyRevenue: [],
          recentBookings: [],
          pendingPaymentBookings: [],
          popularPackages: [],
        }];
      },
    },
    getUserCollection() {
      return {
        collectionName: 'user',
        aggregate() {
          return { toArray: async () => [] };
        },
      };
    },
    packages: {
      collection: { name: 'cateringpackages' },
      countDocuments: async () => 0,
    },
  });

  const overview = await repository.overview(new Date('2026-03-15T12:00:00.000Z'));

  assert.equal(overview.totalCustomers, 0);
  assert.equal(overview.totalManagers, 0);
  assert.equal(overview.totalPackages, 0);
  assert.equal(overview.totalBookings, 0);
  assert.equal(overview.completedEvents, 0);
  assert.equal(overview.totalRevenue, 0);
  assert.deepEqual(overview.pendingPayments, {
    count: 0,
    totalAmount: 0,
    bookings: [],
  });
  assert.equal(overview.monthlyRevenue.length, 12);
  assert.ok(overview.monthlyRevenue.every(({ revenue }) => revenue === 0));
  assert.deepEqual(overview.bookingStatusDistribution, []);
  assert.deepEqual(overview.recentBookings, []);
  assert.deepEqual(overview.popularPackages, []);
});
