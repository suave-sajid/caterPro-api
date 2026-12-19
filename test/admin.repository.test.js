import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBookingStatusDistributionPipeline,
  buildDashboardBookingPipeline,
  buildMonthlyBookingsPipeline,
  buildMonthlyVerifiedRevenuePipeline,
  buildPopularPackagesPipeline,
  buildRoleCountsPipeline,
  createAdminRepository,
} from '../src/modules/admin/admin.repository.js';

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
  assert.deepEqual(monthlyRevenue[0].$match, {
    bookingStatus: 'completed',
    paymentStatus: 'paid',
  });
  assert.equal(monthlyRevenue[1].$group._id.$dateToString.date, '$eventDate');
  assert.equal(monthlyRevenue[1].$group.revenue.$sum, '$totalPrice');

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
        if (pipeline[0].$match?.paymentStatus === 'paid') return [{ month: '2026-01', revenue: 50 }];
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
