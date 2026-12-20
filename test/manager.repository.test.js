import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildManagerOverviewPipeline,
  createManagerRepository,
} from '../src/modules/manager/manager.repository.js';

const now = new Date('2026-03-15T12:00:00.000Z');

test('manager overview pipeline scopes every analytic to its authenticated owner', () => {
  const pipeline = buildManagerOverviewPipeline('manager-1', {
    now,
    packageCollectionName: 'cateringpackages',
  });
  const facets = pipeline[1].$facet;

  assert.deepEqual(pipeline[0], { $match: { managerId: 'manager-1' } });
  assert.deepEqual(facets.summary[0].$group, {
    _id: null,
    totalBookingRequests: { $sum: 1 },
    confirmedBookings: {
      $sum: {
        $cond: [{ $eq: ['$bookingStatus', 'confirmed'] }, 1, 0],
      },
    },
    completedEvents: {
      $sum: {
        $cond: [{ $eq: ['$bookingStatus', 'completed'] }, 1, 0],
      },
    },
  });
  assert.equal(facets.monthlyRevenue, undefined);
  assert.equal(facets.bookingStatusDistribution[0].$group._id, '$bookingStatus');
  assert.equal(facets.mostPopularPackages[3].$limit, 5);
  assert.deepEqual(facets.upcomingEvents[0], {
    $match: {
      bookingStatus: 'confirmed',
      eventDate: { $gte: now },
    },
  });
  assert.deepEqual(
    facets.upcomingEvents.at(-1).$project.eventStatus,
    { $ifNull: ['$eventStatus', '$bookingStatus'] },
  );

  const packageLookups = [
    facets.mostPopularPackages,
    facets.recentBookingRequests,
    facets.upcomingEvents,
  ]
    .flat()
    .filter((stage) => stage.$lookup?.from === 'cateringpackages');
  assert.equal(packageLookups.length, 3);
  for (const stage of packageLookups) {
    assert.deepEqual(
      stage.$lookup.pipeline[0].$match.$expr.$and[1],
      { $eq: ['$managerId', 'manager-1'] },
    );
  }
});

test('manager overview returns scoped summary, zero-filled revenue, and activity lists', async () => {
  const requestedManagerId = 'manager-1';
  let pipeline;
  const monthlyRevenue = Array.from({ length: 12 }, (_, index) => {
    const month = new Date(Date.UTC(2025, 3 + index, 1))
      .toISOString()
      .slice(0, 7);
    return {
      month,
      revenue: month === '2025-04' ? 12500 : month === '2026-03' ? 60000 : 0,
    };
  });
  const repository = createManagerRepository({
    bookings: {
      async aggregate(value) {
        pipeline = value;
        return [{
          summary: [{
            totalBookingRequests: 14,
            confirmedBookings: 6,
            completedEvents: 4,
          }],
          bookingStatusDistribution: [{ status: 'pending', count: 8 }],
          mostPopularPackages: [{ packageId: 'package-1', bookingCount: 5 }],
          recentBookingRequests: [{ bookingId: 'booking-1' }],
          upcomingEvents: [{ bookingId: 'booking-2' }],
        }];
      },
    },
    packages: {
      collection: { name: 'cateringpackages' },
      async countDocuments(filter) {
        assert.deepEqual(filter, { managerId: requestedManagerId });
        return 9;
      },
    },
    payments: {
      async summary(managerId, requestedNow) {
        assert.equal(managerId, requestedManagerId);
        assert.equal(requestedNow, now);
        return {
          totalReceivedRevenue: 72500,
          totalSuccessfulPayments: 3,
          totalPendingPayments: 1,
          monthlyRevenue,
        };
      },
    },
  });

  const overview = await repository.overview(requestedManagerId, now);

  assert.deepEqual(pipeline[0], { $match: { managerId: requestedManagerId } });
  assert.deepEqual(overview, {
    totalCateringPackages: 9,
    totalBookingRequests: 14,
    confirmedBookings: 6,
    completedEvents: 4,
    totalRevenueReceived: 72500,
    successfulTransactions: 3,
    completedEventsAwaitingPayment: 1,
    monthlyRevenue,
    bookingStatusDistribution: [{ status: 'pending', count: 8 }],
    mostPopularPackages: [{ packageId: 'package-1', bookingCount: 5 }],
    recentBookingRequests: [{ bookingId: 'booking-1' }],
    upcomingEvents: [{ bookingId: 'booking-2' }],
  });
});

test('manager overview handles no bookings and no packages', async () => {
  const repository = createManagerRepository({
    bookings: { async aggregate() { return [{}]; } },
    packages: {
      collection: { name: 'cateringpackages' },
      async countDocuments(filter) {
        assert.deepEqual(filter, { managerId: 'manager-1' });
        return 0;
      },
    },
    payments: {
      async summary() {
        return {
          totalReceivedRevenue: 0,
          totalSuccessfulPayments: 0,
          totalPendingPayments: 0,
          monthlyRevenue: Array.from({ length: 12 }, (_, index) => ({
            month: new Date(Date.UTC(2025, 3 + index, 1))
              .toISOString()
              .slice(0, 7),
            revenue: 0,
          })),
        };
      },
    },
  });

  const overview = await repository.overview('manager-1', now);

  assert.equal(overview.totalCateringPackages, 0);
  assert.equal(overview.totalBookingRequests, 0);
  assert.equal(overview.confirmedBookings, 0);
  assert.equal(overview.completedEvents, 0);
  assert.equal(overview.totalRevenueReceived, 0);
  assert.equal(overview.successfulTransactions, 0);
  assert.equal(overview.completedEventsAwaitingPayment, 0);
  assert.equal(overview.monthlyRevenue.length, 12);
  assert.ok(overview.monthlyRevenue.every(({ revenue }) => revenue === 0));
  assert.deepEqual(overview.bookingStatusDistribution, []);
  assert.deepEqual(overview.mostPopularPackages, []);
  assert.deepEqual(overview.recentBookingRequests, []);
  assert.deepEqual(overview.upcomingEvents, []);
});

test('manager overview pipeline requires an authenticated manager ID', () => {
  assert.throws(
    () => buildManagerOverviewPipeline(''),
    /manager ID is required/,
  );
});
