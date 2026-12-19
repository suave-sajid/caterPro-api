import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import test from 'node:test';
import {
  buildAdminBookingDetailsPipeline,
  buildAdminBookingListPipeline,
  buildAdminFilter,
  buildAdminTransactionDetailsPipeline,
  buildAdminTransactionFilter,
  buildAdminTransactionListPipeline,
  buildCustomerBookingCountPipeline,
  buildCustomerBookingHistoryPipeline,
  buildCustomerDashboardPipeline,
  createBookingRepository,
} from '../src/modules/bookings/booking.repository.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';

test('admin transaction listing searches related records, paginates, and omits unavailable gateway fields', async () => {
  const filters = { page: 2, limit: 5, paymentStatus: 'paid' };
  const searchMatches = {
    customerIds: ['customer-1'],
    packageIds: ['64b64c0f9f1f1f1f1f1f1111'],
    bookingId: '',
  };
  const transaction = {
    transactionId: null,
    bookingId,
    customer: { id: 'customer-1', name: 'Taylor Example', email: 'taylor@example.com' },
    package: { id: 'package-1', name: 'Buffet' },
    bookingAmount: 850,
    paymentMethod: null,
    paymentStatus: 'paid',
    paymentDate: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const calls = [];
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        calls.push(['aggregate', pipeline]);
        return [transaction];
      },
      async countDocuments(filter) {
        calls.push(['countDocuments', filter]);
        return 6;
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.listTransactions(filters, searchMatches), {
    items: [transaction],
    pagination: {
      totalCount: 6,
      currentPage: 2,
      totalPages: 2,
      pageSize: 5,
    },
  });
  assert.deepEqual(calls, [
    ['aggregate', buildAdminTransactionListPipeline(filters, searchMatches, {
      packageCollectionName: 'packages',
    })],
    ['countDocuments', buildAdminTransactionFilter(filters, searchMatches)],
  ]);
  const pipeline = calls[0][1];
  assert.deepEqual(pipeline.slice(0, 4), [
    { $match: buildAdminTransactionFilter(filters, searchMatches) },
    { $sort: { updatedAt: -1, _id: -1 } },
    { $skip: 5 },
    { $limit: 5 },
  ]);
  assert.equal(pipeline.some((stage) => stage.$lookup?.from === 'user'), true);
  assert.equal(pipeline.some((stage) => stage.$lookup?.from === 'packages'), true);
  const projection = pipeline.at(-1).$project;
  assert.deepEqual(projection.package.$cond[1], {
    id: { $toString: '$package._id' },
    name: { $ifNull: ['$package.name', null] },
  });
  assert.deepEqual(projection.transactionId, { $literal: null });
  assert.deepEqual(projection.paymentMethod, { $literal: null });
  assert.deepEqual(projection.paymentDate, { $literal: null });
});

test('admin transaction details read the booking payment record by booking ID', async () => {
  const transaction = {
    transactionId: null,
    bookingId,
    bookingAmount: 500,
    paymentStatus: 'due',
  };
  let actualPipeline;
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        actualPipeline = pipeline;
        return [transaction];
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.findTransactionDetails(bookingId), transaction);
  assert.deepEqual(actualPipeline, buildAdminTransactionDetailsPipeline(bookingId, {
    packageCollectionName: 'packages',
  }));
  assert.equal(actualPipeline[0].$match._id.toString(), bookingId);
});

test('admin transaction search with no matching references returns no records', () => {
  const filter = buildAdminTransactionFilter({ paymentStatus: 'due' }, {
    customerIds: [],
    packageIds: [],
    bookingId: 'No matching record',
  });
  assert.deepEqual(filter, {
    paymentStatus: 'due',
    $or: [{ _id: { $in: [] } }],
  });
});

test('admin booking filter searches customer, manager, package, and booking IDs', () => {
  const searchMatches = {
    customerIds: ['customer-1'],
    managerIds: ['manager-1'],
    packageIds: ['64b64c0f9f1f1f1f1f1f1111'],
    bookingId,
  };
  const filter = buildAdminFilter({
    bookingStatus: 'completed',
    paymentStatus: 'due',
  }, searchMatches);

  assert.equal(filter.bookingStatus, 'completed');
  assert.equal(filter.paymentStatus, 'due');
  assert.deepEqual(filter.$or, [
    { customerId: { $in: searchMatches.customerIds } },
    { managerId: { $in: searchMatches.managerIds } },
    { packageId: { $in: searchMatches.packageIds } },
    { _id: new mongoose.Types.ObjectId(bookingId) },
  ]);
});

test('admin booking listing paginates joined records and preserves filtered totals', async () => {
  const filters = {
    page: 2,
    limit: 5,
    bookingStatus: 'confirmed',
    paymentStatus: 'not_due',
  };
  const searchMatches = {
    customerIds: ['customer-1'],
    managerIds: ['manager-1'],
    packageIds: [],
    bookingId: '',
  };
  const expectedPipeline = buildAdminBookingListPipeline(
    filters,
    searchMatches,
    { packageCollectionName: 'packages' },
  );
  const returnedBooking = {
    id: bookingId,
    customer: { id: 'customer-1', name: 'Taylor Example', email: 'taylor@example.com' },
    manager: { id: 'manager-1', name: 'Manager Example', email: 'manager@example.com' },
    package: { id: 'package-1', name: 'Buffet', images: [] },
    bookingStatus: 'confirmed',
    paymentStatus: 'not_due',
  };
  const calls = [];
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        calls.push(['aggregate', pipeline]);
        return [returnedBooking];
      },
      async countDocuments(filter) {
        calls.push(['countDocuments', filter]);
        return 12;
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.listAdmin(filters, searchMatches), {
    items: [returnedBooking],
    pagination: {
      totalCount: 12,
      currentPage: 2,
      totalPages: 3,
      pageSize: 5,
    },
  });
  assert.deepEqual(calls, [
    ['aggregate', buildAdminBookingListPipeline(filters, searchMatches, {
      packageCollectionName: 'packages',
    })],
    ['countDocuments', buildAdminFilter(filters, searchMatches)],
  ]);
  assert.deepEqual(expectedPipeline.slice(0, 4), [
    { $match: buildAdminFilter(filters, searchMatches) },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: 5 },
    { $limit: 5 },
  ]);
  assert.equal(expectedPipeline.some((stage) => stage.$lookup?.from === 'user'), true);
  assert.equal(expectedPipeline.some((stage) => stage.$lookup?.from === 'packages'), true);
});

test('admin booking details resolve safe participant and package fields', async () => {
  const details = {
    id: bookingId,
    customer: { id: 'customer-1', name: 'Taylor Example' },
    manager: { id: 'manager-1', name: 'Manager Example' },
    package: { id: 'package-1', name: 'Buffet' },
    eventLocation: 'Community Hall',
    specialRequests: 'Vegetarian menu',
  };
  let actualPipeline;
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        actualPipeline = pipeline;
        return [details];
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.findAdminDetails(bookingId), details);
  assert.deepEqual(actualPipeline, buildAdminBookingDetailsPipeline(bookingId, {
    packageCollectionName: 'packages',
  }));
  assert.deepEqual(actualPipeline[0], {
    $match: { _id: actualPipeline[0].$match._id },
  });
  assert.equal(actualPipeline[0].$match._id.toString(), bookingId);
});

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
