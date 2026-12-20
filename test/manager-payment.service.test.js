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
