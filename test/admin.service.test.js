import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdminService } from '../src/modules/admin/admin.service.js';

test('admin transaction reads reuse booking records and report missing transaction IDs', async () => {
  const calls = [];
  const service = createAdminService({
    admin: {
      async dashboardSummary() {
        return {};
      },
      async transactionSummary() {
        return {
          totalSuccessfulPayments: 1,
          totalRevenue: 850,
          pendingPayments: 2,
          failedPayments: null,
        };
      },
      async analytics() {
        return {};
      },
    },
    bookings: {
      async listTransactions(query, searchMatches) {
        calls.push(['listTransactions', query, searchMatches]);
        return { items: [] };
      },
      async findTransactionDetails(id) {
        calls.push(['findTransactionDetails', id]);
        return id === 'booking-1' ? { bookingId: id, paymentStatus: 'paid' } : null;
      },
      async listAwaitingPayment(query) {
        calls.push(['listAwaitingPayment', query]);
        return { items: [] };
      },
    },
    users: {
      async findBookingParticipantIdsBySearch(search) {
        calls.push(['findBookingParticipantIdsBySearch', search]);
        return { customerIds: ['customer-1'], managerIds: [] };
      },
    },
    packages: {
      async findIdsBySearch(search) {
        calls.push(['findPackageIdsBySearch', search]);
        return ['package-1'];
      },
    },
  });
  const transactionQuery = {
    page: 2,
    limit: 5,
    paymentStatus: 'paid',
    search: 'Taylor',
  };
  await service.listTransactions(transactionQuery);
  assert.deepEqual(calls, [
    ['findBookingParticipantIdsBySearch', 'Taylor'],
    ['findPackageIdsBySearch', 'Taylor'],
    ['listTransactions', transactionQuery, {
      customerIds: ['customer-1'],
      packageIds: ['package-1'],
      bookingId: 'Taylor',
    }],
  ]);
  assert.deepEqual(await service.getTransactionSummary(), {
    totalSuccessfulPayments: 1,
    totalRevenue: 850,
    pendingPayments: 2,
    failedPayments: null,
  });
  assert.deepEqual(await service.getTransaction('booking-1'), {
    bookingId: 'booking-1',
    paymentStatus: 'paid',
  });
  await service.listAwaitingPayment({ page: 1, limit: 10 });

  await assert.rejects(
    service.getTransaction('missing'),
    (error) => error.statusCode === 404 && error.code === 'TRANSACTION_NOT_FOUND',
  );
  assert.deepEqual(calls.at(-1), ['findTransactionDetails', 'missing']);
});

test('admin customer listing returns safe customer data and total booking counts', async () => {
  const calls = [];
  const service = createAdminService({
    admin: {},
    users: {
      async list(query) {
        calls.push(['list', query]);
        return {
          items: [{
            id: 'customer-1',
            name: 'Taylor Example',
            email: 'taylor@example.com',
            image: 'https://example.com/avatar.png',
            role: 'Customer',
            banned: false,
            createdAt: new Date('2026-02-01T00:00:00.000Z'),
            password: 'never expose',
          }],
          pagination: { currentPage: 1, totalCount: 1 },
        };
      },
    },
    bookings: {
      async countByCustomerIds(ids) {
        calls.push(['countByCustomerIds', ids]);
        return [{ _id: 'customer-1', totalBookings: 4 }];
      },
    },
  });

  const result = await service.listCustomers({
    page: 1,
    limit: 10,
    search: 'Taylor',
    status: 'active',
  });

  assert.deepEqual(calls, [
    ['list', {
      page: 1,
      limit: 10,
      search: 'Taylor',
      status: 'active',
      role: 'customer',
    }],
    ['countByCustomerIds', ['customer-1']],
  ]);
  assert.deepEqual(result.items[0], {
    id: 'customer-1',
    name: 'Taylor Example',
    email: 'taylor@example.com',
    image: 'https://example.com/avatar.png',
    createdAt: new Date('2026-02-01T00:00:00.000Z'),
    active: true,
    totalBookings: 4,
  });
  assert.equal(result.items[0].password, undefined);
  assert.equal(result.items[0].role, undefined);
});

test('admin customer details include scoped booking history and reject non-customers', async () => {
  const calls = [];
  const service = createAdminService({
    admin: {},
    users: {
      async findById(id) {
        calls.push(['findById', id]);
        return id === 'customer-1'
          ? {
            id,
            role: 'customer',
            name: 'Taylor Example',
            email: 'taylor@example.com',
            image: null,
            banned: true,
          }
          : { id, role: 'Catering Manager' };
      },
    },
    bookings: {
      async listCustomerHistory(id, pagination) {
        calls.push(['listCustomerHistory', id, pagination]);
        return {
          items: [{ id: 'booking-1', packageName: 'Celebration Buffet' }],
          pagination: {
            currentPage: pagination.page,
            pageSize: pagination.limit,
            totalCount: 1,
            totalPages: 1,
          },
        };
      },
    },
  });
  const pagination = { page: 1, limit: 5 };

  assert.deepEqual(await service.getCustomerDetails('customer-1', pagination), {
    customer: {
      id: 'customer-1',
      name: 'Taylor Example',
      email: 'taylor@example.com',
      image: null,
      createdAt: null,
      active: false,
      totalBookings: 1,
    },
    bookingHistory: {
      items: [{ id: 'booking-1', packageName: 'Celebration Buffet' }],
      pagination: {
        currentPage: 1,
        pageSize: 5,
        totalCount: 1,
        totalPages: 1,
      },
    },
  });
  assert.deepEqual(calls, [
    ['findById', 'customer-1'],
    ['listCustomerHistory', 'customer-1', pagination],
  ]);
  await assert.rejects(
    service.getCustomerDetails('manager-1', pagination),
    (error) => error.statusCode === 404 && error.code === 'CUSTOMER_NOT_FOUND',
  );
});

test('admin category list uses the repository list that includes inactive categories', async () => {
  const categories = [
    { _id: 'category-1', name: 'Active category', isActive: true },
    { _id: 'category-2', name: 'Inactive category', isActive: false },
  ];
  const service = createAdminService({
    admin: {},
    categories: {
      async listAll() {
        return categories;
      },
    },
  });

  assert.deepEqual(await service.listCategories(), categories);
});
