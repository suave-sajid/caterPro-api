import assert from 'node:assert/strict';
import test from 'node:test';
import { createManagerService } from '../src/modules/manager/manager.service.js';

test('manager payment service always scopes repository calls to the authenticated manager', async () => {
  const calls = [];
  const payments = {
    async listPayments(managerId, query) {
      calls.push(['listPayments', managerId, query]);
      return { items: [], pagination: { totalCount: 0 } };
    },
    async summary(managerId) {
      calls.push(['summary', managerId]);
      return { totalReceivedRevenue: 0 };
    },
    async listPendingPayments(managerId, query) {
      calls.push(['listPendingPayments', managerId, query]);
      return { items: [], pagination: { totalCount: 0 } };
    },
    async findPaymentDetails(id, managerId) {
      calls.push(['findPaymentDetails', id, managerId]);
      return id === 'payment-1' ? { paymentId: id } : null;
    },
  };
  const service = createManagerService({}, payments);
  const query = { page: 1, limit: 20 };

  await service.listPayments(query, 'manager-1');
  await service.getPaymentSummary('manager-1');
  await service.listPendingPayments(query, 'manager-1');
  assert.deepEqual(await service.getPayment('payment-1', 'manager-1'), {
    paymentId: 'payment-1',
  });

  assert.deepEqual(calls, [
    ['listPayments', 'manager-1', query],
    ['summary', 'manager-1'],
    ['listPendingPayments', 'manager-1', query],
    ['findPaymentDetails', 'payment-1', 'manager-1'],
  ]);
});

test('payment details return not found for records outside the manager scope', async () => {
  const service = createManagerService({}, {
    async findPaymentDetails() {
      return null;
    },
  });

  await assert.rejects(
    service.getPayment('payment-2', 'manager-1'),
    (error) => error.statusCode === 404 && error.code === 'PAYMENT_NOT_FOUND',
  );
});

test('manager payment operations reject a missing authenticated identity', async () => {
  const service = createManagerService({}, {});
  assert.throws(
    () => service.getPaymentSummary(''),
    (error) => error.statusCode === 401 && error.code === 'UNAUTHENTICATED',
  );
});

test('manager profile service reads and updates only the authenticated manager record', async () => {
  const calls = [];
  const user = {
    _id: 'manager-1',
    id: 'manager-1',
    name: 'Taylor',
    email: 'taylor@example.com',
    image: null,
    role: 'Catering Manager',
    businessName: 'Taylor Catering',
    businessDescription: 'Fresh catering',
    businessContactNumber: '+880 1712345678',
    businessAddress: 'Dhaka',
    businessImage: null,
    password: 'must-not-be-returned',
  };
  const users = {
    async findManagerProfileById(managerId) {
      calls.push(['find', managerId]);
      return user;
    },
    async updateManagerProfile(managerId, changes) {
      calls.push(['update', managerId, changes]);
      return { ...user, ...changes };
    },
  };
  const service = createManagerService({}, {}, users);
  const profile = await service.getProfile('manager-1');
  const updated = await service.updateProfile('manager-1', {
    name: 'Taylor Smith',
    businessName: 'Taylor Smith Catering',
  });

  assert.equal(profile.id, 'manager-1');
  assert.equal(profile.email, 'taylor@example.com');
  assert.equal(profile.businessName, 'Taylor Catering');
  assert.equal(Object.hasOwn(profile, 'password'), false);
  assert.equal(updated.name, 'Taylor Smith');
  assert.deepEqual(calls, [
    ['find', 'manager-1'],
    ['update', 'manager-1', {
      name: 'Taylor Smith',
      businessName: 'Taylor Smith Catering',
    }],
  ]);
});

test('manager profile service returns not found for a missing manager profile', async () => {
  const service = createManagerService({}, {}, {
    async findManagerProfileById() {
      return null;
    },
    async updateManagerProfile() {
      return null;
    },
  });

  await assert.rejects(
    service.getProfile('manager-1'),
    (error) => error.statusCode === 404 && error.code === 'MANAGER_NOT_FOUND',
  );
  await assert.rejects(
    service.updateProfile('manager-1', { name: 'Taylor Smith' }),
    (error) => error.statusCode === 404 && error.code === 'MANAGER_NOT_FOUND',
  );
});
