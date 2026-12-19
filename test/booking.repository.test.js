import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCustomerDashboardPipeline,
  createBookingRepository,
} from '../src/modules/bookings/booking.repository.js';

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
