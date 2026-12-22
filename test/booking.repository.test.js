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
  buildCustomerBookingDetailsPipeline,
  buildCustomerBookingFilter,
  buildCustomerBookingHistoryPipeline,
  buildCustomerBookingListPipeline,
  buildCustomerDashboardPipeline,
  buildUpcomingCustomerBookingsPipeline,
  buildManagerBookingDetailsPipeline,
  buildManagerBookingFilter,
  buildManagerBookingListPipeline,
  buildManagerEventDetailsPipeline,
  buildManagerEventFilter,
  buildManagerEventListPipeline,
  createBookingRepository,
} from '../src/modules/bookings/booking.repository.js';
import Payment from '../src/modules/payments/payment.model.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';

test('admin transaction listing searches related records, paginates, and includes saved payment fields', async () => {
  const filters = { page: 2, limit: 5, paymentStatus: 'paid' };
  const searchMatches = {
    customerIds: ['customer-1'],
    packageIds: ['64b64c0f9f1f1f1f1f1f1111'],
    bookingId: '',
  };
  const transaction = {
    transactionId: 'pi_test_123',
    bookingId,
    customer: { id: 'customer-1', name: 'Taylor Example', email: 'taylor@example.com' },
    package: { id: 'package-1', name: 'Buffet' },
    bookingAmount: 850,
    paymentMethod: 'card',
    paymentStatus: 'paid',
    paymentDate: new Date('2026-01-02T00:00:00.000Z'),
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
  assert.equal(pipeline.some((stage) => stage.$lookup?.from === Payment.collection.name), true);
  const projection = pipeline.at(-1).$project;
  assert.deepEqual(projection.package.$cond[1], {
    id: { $toString: '$package._id' },
    name: { $ifNull: ['$package.name', null] },
  });
  assert.deepEqual(projection.transactionId, {
    $ifNull: ['$payment.stripePaymentIntentId', null],
  });
  assert.deepEqual(projection.paymentId, {
    $cond: [
      { $ifNull: ['$payment._id', false] },
      { $toString: '$payment._id' },
      null,
    ],
  });
  assert.deepEqual(projection.manager.$cond[1], {
    id: '$manager.id',
    name: '$manager.name',
  });
  assert.deepEqual(projection.paymentMethod, {
    $ifNull: ['$payment.paymentMethod', null],
  });
  assert.deepEqual(projection.paymentStatus, {
    $ifNull: ['$payment.status', '$paymentStatus'],
  });
  assert.deepEqual(projection.refundStatus, {
    $ifNull: ['$payment.refundStatus', null],
  });
  assert.deepEqual(projection.refundAmount.$cond[1], {
    $divide: ['$payment.refundAmount', 100],
  });
  assert.deepEqual(projection.paymentDate, {
    $ifNull: ['$payment.paidAt', { $ifNull: ['$payment.createdAt', null] }],
  });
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

test('customer booking filters and list pipelines preserve customer ownership and sort safely', () => {
  const filters = {
    page: 2,
    limit: 5,
    bookingStatus: 'confirmed',
    paymentStatus: 'due',
    eventDateFrom: new Date('2027-01-01T00:00:00.000Z'),
    eventDateTo: new Date('2027-12-31T23:59:59.999Z'),
    sort: 'event_date_asc',
  };
  assert.deepEqual(buildCustomerBookingFilter('customer-1', filters), {
    customerId: 'customer-1',
    bookingStatus: 'confirmed',
    paymentStatus: 'due',
    eventDate: {
      $gte: filters.eventDateFrom,
      $lte: filters.eventDateTo,
    },
  });

  const pipeline = buildCustomerBookingListPipeline('customer-1', filters, 'packages');
  assert.deepEqual(pipeline.slice(0, 4), [
    { $match: buildCustomerBookingFilter('customer-1', filters) },
    { $sort: { eventDate: 1, _id: 1 } },
    { $skip: 5 },
    { $limit: 5 },
  ]);
  assert.equal(pipeline.some((stage) => stage.$lookup?.from === 'packages'), true);

  const details = buildCustomerBookingDetailsPipeline(bookingId, 'customer-1', 'packages');
  assert.deepEqual(details[0].$match, {
    _id: new mongoose.Types.ObjectId(bookingId),
    customerId: 'customer-1',
  });
  assert.equal(details[1].$lookup.from, 'packages');
});

test('upcoming customer bookings include only future pending or confirmed bookings', () => {
  const now = new Date('2027-05-01T00:00:00.000Z');
  const pipeline = buildUpcomingCustomerBookingsPipeline(
    'customer-1',
    { limit: 3, now },
    'packages',
  );
  assert.deepEqual(pipeline.slice(0, 3), [
    {
      $match: {
        customerId: 'customer-1',
        bookingStatus: { $in: ['pending', 'confirmed'] },
        eventDate: { $gt: now },
      },
    },
    { $sort: { eventDate: 1, _id: 1 } },
    { $limit: 3 },
  ]);
  assert.equal(pipeline[3].$lookup.from, 'packages');
});

test('customer booking list scopes filters, pagination, and package lookup', async () => {
  const filters = {
    page: 2,
    limit: 3,
    bookingStatus: 'confirmed',
    paymentStatus: 'due',
    sort: 'event_date_asc',
  };
  const items = [{ id: bookingId, package: { name: 'Buffet' } }];
  const calls = [];
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        calls.push(['aggregate', pipeline]);
        return items;
      },
      async countDocuments(filter) {
        calls.push(['countDocuments', filter]);
        return 7;
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.listForCustomer('customer-1', filters), {
    items,
    pagination: {
      totalCount: 7,
      currentPage: 2,
      totalPages: 3,
      pageSize: 3,
    },
  });
  assert.deepEqual(calls, [
    ['aggregate', buildCustomerBookingListPipeline('customer-1', filters, 'packages')],
    ['countDocuments', buildCustomerBookingFilter('customer-1', filters)],
  ]);
});

test('customer dashboard aggregation is scoped and computes the required totals', async () => {
  let pipeline;
  const now = new Date('2027-05-01T00:00:00.000Z');
  const collections = {
    packages: { collection: { name: 'packages' } },
    payments: { collection: { name: 'payments' } },
  };
  const expected = {
    totalBookings: 4,
    pendingBookingRequests: 1,
    pendingRequests: 1,
    confirmedBookings: 1,
    completedBookings: 2,
    completedEvents: 2,
    cancelledBookings: 0,
    totalAmountPaid: 1250,
    outstandingPaymentAmount: 400,
    upcomingBookings: [],
    recentBookings: [],
  };
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(value) {
        pipeline = value;
        return [{
          summary: [{
            totalBookings: 4,
            pendingBookingRequests: 1,
            confirmedBookings: 1,
            completedBookings: 2,
            cancelledBookings: 0,
            totalAmountPaid: 1250,
            outstandingPaymentAmount: 400,
          }],
          recentBookings: [],
          upcomingBookings: [],
        }];
      },
    },
    ...collections,
  });

  assert.deepEqual(await repository.dashboardForCustomer('customer-1', now), expected);
  assert.deepEqual(pipeline, buildCustomerDashboardPipeline('customer-1', {
    paymentCollectionName: 'payments',
    packageCollectionName: 'packages',
    now,
  }));
  assert.deepEqual(pipeline[0], { $match: { customerId: 'customer-1' } });
  const facets = pipeline[1].$facet;
  assert.equal(facets.summary[0].$lookup.from, 'payments');
  assert.deepEqual(facets.recentBookings.slice(0, 2), [
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 5 },
  ]);
  assert.equal(
    facets.summary[0].$lookup.pipeline[0].$match.$expr.$and[3].$eq[1],
    'paid',
  );
  assert.equal(facets.summary[2].$group.totalAmountPaid.$sum, '$verifiedPaidAmount');
});

test('customer dashboard returns zero counts and empty booking lists when empty', async () => {
  const repository = createBookingRepository({
    bookingModel: { async aggregate() { return [{}]; } },
  });

  assert.deepEqual(await repository.dashboardForCustomer('customer-1'), {
    totalBookings: 0,
    pendingBookingRequests: 0,
    pendingRequests: 0,
    confirmedBookings: 0,
    completedBookings: 0,
    completedEvents: 0,
    cancelledBookings: 0,
    totalAmountPaid: 0,
    outstandingPaymentAmount: 0,
    upcomingBookings: [],
    recentBookings: [],
  });
});

test('customer cancellation update is atomic, owner-scoped, unpaid, and future-only', async () => {
  const currentTime = new Date('2027-05-01T00:00:00.000Z');
  let actualFilter;
  const repository = createBookingRepository({
    bookingModel: {
      findOneAndUpdate(filter, update, options) {
        actualFilter = filter;
        assert.deepEqual(update, { $set: { bookingStatus: 'cancelled' } });
        assert.deepEqual(options, { new: true, runValidators: true });
        return { lean: async () => ({ _id: bookingId, bookingStatus: 'cancelled' }) };
      },
    },
  });

  assert.equal(
    (await repository.cancelForCustomer(bookingId, 'customer-1', currentTime)).bookingStatus,
    'cancelled',
  );
  assert.deepEqual(actualFilter, {
    _id: bookingId,
    customerId: 'customer-1',
    bookingStatus: { $in: ['pending', 'confirmed'] },
    paymentStatus: { $ne: 'paid' },
    eventDate: { $gt: currentTime },
  });
});

test('manager booking filters always scope manager and apply customer, status, and date criteria', () => {
  const filters = {
    bookingStatus: 'pending',
    customerIds: ['customer-1'],
    eventDateFrom: new Date('2027-01-01T00:00:00.000Z'),
    eventDateTo: new Date('2027-12-31T23:59:59.999Z'),
  };
  assert.deepEqual(buildManagerBookingFilter('manager-1', filters), {
    managerId: 'manager-1',
    bookingStatus: 'pending',
    customerId: { $in: ['customer-1'] },
    eventDate: {
      $gte: filters.eventDateFrom,
      $lte: filters.eventDateTo,
    },
  });
  assert.deepEqual(buildManagerBookingFilter('manager-1', {
    customerIds: [],
  }), {
    managerId: 'manager-1',
    customerId: { $in: [] },
  });
});

test('manager booking listing paginates scoped records and joins their package details', async () => {
  const filters = {
    page: 2,
    limit: 5,
    bookingStatus: 'confirmed',
    customerIds: ['customer-1'],
  };
  const returnedBooking = {
    id: bookingId,
    customer: { id: 'customer-1', name: 'Taylor Example' },
    package: { id: 'package-1', name: 'Buffet', images: [] },
    bookingStatus: 'confirmed',
  };
  const expectedPipeline = buildManagerBookingListPipeline(
    'manager-1',
    filters,
    { packageCollectionName: 'packages' },
  );
  const calls = [];
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        calls.push(['aggregate', pipeline]);
        return [returnedBooking];
      },
      async countDocuments(filter) {
        calls.push(['countDocuments', filter]);
        return 6;
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.listForManager('manager-1', filters), {
    items: [returnedBooking],
    pagination: { totalCount: 6, currentPage: 2, totalPages: 2, pageSize: 5 },
  });
  assert.deepEqual(calls, [
    ['aggregate', expectedPipeline],
    ['countDocuments', buildManagerBookingFilter('manager-1', filters)],
  ]);
  assert.deepEqual(expectedPipeline.slice(0, 4), [
    { $match: buildManagerBookingFilter('manager-1', filters) },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: 5 },
    { $limit: 5 },
  ]);
  const packageLookup = expectedPipeline.find((stage) => stage.$lookup?.from === 'packages').$lookup;
  assert.deepEqual(packageLookup.pipeline[0].$match.$expr.$and, [
    { $eq: ['$_id', '$$packageId'] },
    { $eq: ['$managerId', '$$bookingManagerId'] },
  ]);
  assert.equal('menuItems' in expectedPipeline.at(-1).$project.package.$cond[1], false);
});

test('manager booking details are queried by booking ID and authenticated manager ID', async () => {
  let actualPipeline;
  const details = { id: bookingId, package: { menuItems: [] } };
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        actualPipeline = pipeline;
        return [details];
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.findManagerDetails(bookingId, 'manager-1'), details);
  assert.deepEqual(actualPipeline, buildManagerBookingDetailsPipeline(
    bookingId,
    'manager-1',
    { packageCollectionName: 'packages' },
  ));
  assert.equal(actualPipeline[0].$match._id.toString(), bookingId);
  assert.equal(actualPipeline[0].$match.managerId, 'manager-1');
  assert.equal(
    actualPipeline.at(-1).$project.package.$cond[1].menuItems,
    '$package.menuItems',
  );
});

test('manager event filter scopes ownership and applies status, date, and safe search matches', () => {
  const filters = {
    eventStatus: 'preparation',
    eventDateFrom: new Date('2027-01-01T00:00:00.000Z'),
    eventDateTo: new Date('2027-12-31T23:59:59.999Z'),
  };
  const filter = buildManagerEventFilter('manager-1', filters, {
    customerIds: ['customer-1'],
    packageIds: [bookingId],
    search: 'Hall.*',
  });

  assert.equal(filter.managerId, 'manager-1');
  assert.deepEqual(filter.bookingStatus, { $in: ['confirmed', 'completed'] });
  assert.deepEqual(filter.$expr, {
    $eq: [
      { $ifNull: ['$eventStatus', '$bookingStatus'] },
      'preparation',
    ],
  });
  assert.deepEqual(filter.eventDate, {
    $gte: filters.eventDateFrom,
    $lte: filters.eventDateTo,
  });
  assert.deepEqual(filter.$or.slice(0, 2), [
    { customerId: { $in: ['customer-1'] } },
    { packageId: { $in: [bookingId] } },
  ]);
  assert.equal(filter.$or[2].eventLocation.source, 'Hall\\.\\*');
  assert.deepEqual(
    buildManagerEventFilter('manager-1', {}).$expr,
    {
      $in: [
        { $ifNull: ['$eventStatus', '$bookingStatus'] },
        ['confirmed', 'preparation', 'in_progress'],
      ],
    },
  );
});

test('manager event list uses authenticated owner, filters, pagination, and related details', async () => {
  const filters = { page: 2, limit: 5, eventStatus: 'in_progress' };
  const searchMatches = {
    customerIds: ['customer-1'],
    packageIds: ['package-1'],
    search: 'Hall',
  };
  const item = { id: bookingId, eventStatus: 'in_progress' };
  const expectedPipeline = buildManagerEventListPipeline(
    'manager-1',
    filters,
    searchMatches,
    { packageCollectionName: 'packages' },
  );
  const calls = [];
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(pipeline) {
        calls.push(['aggregate', pipeline]);
        return [item];
      },
      async countDocuments(filter) {
        calls.push(['countDocuments', filter]);
        return 7;
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.listManagerEvents('manager-1', filters, searchMatches), {
    items: [item],
    pagination: { totalCount: 7, currentPage: 2, totalPages: 2, pageSize: 5 },
  });
  assert.deepEqual(calls, [
    ['aggregate', expectedPipeline],
    ['countDocuments', buildManagerEventFilter('manager-1', filters, searchMatches)],
  ]);
  assert.deepEqual(expectedPipeline.slice(0, 4), [
    { $match: buildManagerEventFilter('manager-1', filters, searchMatches) },
    { $sort: { eventDate: 1, _id: 1 } },
    { $skip: 5 },
    { $limit: 5 },
  ]);
  assert.deepEqual(
    expectedPipeline.at(-1).$project.eventStatus,
    { $ifNull: ['$eventStatus', '$bookingStatus'] },
  );
});

test('manager event details and progress updates remain manager-scoped and conditional', async () => {
  const event = { id: bookingId, eventStatus: 'confirmed' };
  let pipeline;
  const calls = [];
  const repository = createBookingRepository({
    bookingModel: {
      async aggregate(actualPipeline) {
        pipeline = actualPipeline;
        return [event];
      },
      findOneAndUpdate(filter, update, options) {
        calls.push([filter, update, options]);
        return { lean: async () => event };
      },
    },
    packages: { collection: { name: 'packages' } },
  });

  assert.deepEqual(await repository.findManagerEventDetails(bookingId, 'manager-1'), event);
  assert.deepEqual(pipeline, buildManagerEventDetailsPipeline(
    bookingId,
    'manager-1',
    { packageCollectionName: 'packages' },
  ));
  assert.equal(pipeline[0].$match._id.toString(), bookingId);
  assert.equal(pipeline[0].$match.managerId, 'manager-1');
  assert.equal(pipeline.at(-1).$project.package.$cond[1].menuItems, '$package.menuItems');

  const updated = await repository.updateEventProgress(
    bookingId,
    'manager-1',
    'confirmed',
    { eventStatus: 'preparation' },
  );
  assert.deepEqual(updated, event);
  assert.equal(calls[0][0].managerId, 'manager-1');
  assert.equal(calls[0][0].bookingStatus, 'confirmed');
  assert.deepEqual(calls[0][0].$or, [
    { eventStatus: 'confirmed' },
    { eventStatus: { $exists: false } },
  ]);
  assert.deepEqual(calls[0][1].$set, { eventStatus: 'preparation' });
  assert.deepEqual(calls[0][2], { new: true, runValidators: true });
});
