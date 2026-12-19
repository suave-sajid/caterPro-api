import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCustomerBookingCountPipeline,
  buildCustomerBookingHistoryPipeline,
  buildCustomerDashboardPipeline,
  createBookingRepository,
} from '../src/modules/bookings/booking.repository.js';

test('customer booking counts group only the requested customer IDs', async () => {
  const customerIds = ['customer-1', 'customer-2'];
  const pipeline = buildCustomerBookingCountPipeline(customerIds);
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(actualPipeline) {
        assert.deepEqual(actualPipeline, pipeline);
        return [
          { _id: 'customer-1', totalBookings: 3 },
          { _id: 'customer-2', totalBookings: 1 },
        ];
      },
    },
  });

  assert.deepEqual(pipeline[0], {
    $match: { customerId: { $in: customerIds } },
  });
  assert.deepEqual(await repository.countByCustomerIds(customerIds), [
    { _id: 'customer-1', totalBookings: 3 },
    { _id: 'customer-2', totalBookings: 1 },
  ]);
});

test('customer booking history is paginated, scoped, and resolves package names', async () => {
  const pagination = { page: 2, limit: 5 };
  const expectedPipeline = buildCustomerBookingHistoryPipeline(
    'customer-1',
    pagination,
    'catering-packages',
  );
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        assert.deepEqual(pipeline, expectedPipeline);
        return [{
          items: [{ id: 'booking-1', packageName: 'Celebration Buffet' }],
          total: [{ count: 8 }],
        }];
      },
    },
    packages: { collection: { name: 'catering-packages' } },
  });

  assert.deepEqual(expectedPipeline[0], {
    $match: { customerId: 'customer-1' },
  });
  assert.deepEqual(expectedPipeline[1].$facet.items.slice(0, 3), [
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: 5 },
    { $limit: 5 },
  ]);
  assert.equal(expectedPipeline[1].$facet.items[3].$lookup.from, 'catering-packages');
  assert.deepEqual(await repository.listCustomerHistory('customer-1', pagination), {
    items: [{ id: 'booking-1', packageName: 'Celebration Buffet' }],
    pagination: {
      totalCount: 8,
      currentPage: 2,
      totalPages: 2,
      pageSize: 5,
    },
  });
});

test('customer dashboard aggregation is scoped and computes the required totals', async () => {
  let pipeline;
  const expected = {
    totalBookings: 4,
    pendingRequests: 1,
    confirmedBookings: 1,
    completedEvents: 2,
    totalAmountPaid: 1250,
    recentBookings: [],
  };
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(value) {
        pipeline = value;
        return [{
          summary: [{
            totalBookings: 4,
            pendingRequests: 1,
            confirmedBookings: 1,
            completedEvents: 2,
            totalAmountPaid: 1250,
          }],
          recentBookings: [],
        }];
      },
    },
  });

  assert.deepEqual(await repository.dashboardForCustomer('customer-1'), expected);
  assert.deepEqual(pipeline, buildCustomerDashboardPipeline('customer-1'));
  assert.deepEqual(pipeline[0], { $match: { customerId: 'customer-1' } });
  assert.deepEqual(pipeline[1].$facet.recentBookings, [
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 5 },
  ]);
  assert.equal(pipeline[1].$facet.summary[0].$group.totalAmountPaid.$sum.$cond[0].$eq[1], 'paid');
});

test('customer dashboard returns zero counts and no recent bookings when empty', async () => {
  const repository = createBookingRepository({
    bookingModel: { async aggregate() { return [{}]; } },
  });

  assert.deepEqual(await repository.dashboardForCustomer('customer-1'), {
    totalBookings: 0,
    pendingRequests: 0,
    confirmedBookings: 0,
    completedEvents: 0,
    totalAmountPaid: 0,
    recentBookings: [],
  });
});
