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
      async analytics() {
        return {};
      },
    },
    bookings: {
      async listTransactions(query) {
        calls.push(['listTransactions', query]);
        return { items: [] };
      },
      async findForAdmin(id) {
        calls.push(['findForAdmin', id]);
        return id === 'booking-1' ? { _id: id, paymentStatus: 'paid' } : null;
      },
      async listAwaitingPayment(query) {
        calls.push(['listAwaitingPayment', query]);
        return { items: [] };
      },
    },
  });
  const transactionQuery = { page: 2, limit: 5, paymentStatus: 'paid' };
  await service.listTransactions(transactionQuery);
  assert.deepEqual(calls[0], ['listTransactions', transactionQuery]);
  assert.deepEqual(await service.getTransaction('booking-1'), {
    _id: 'booking-1',
    paymentStatus: 'paid',
  });
  await service.listAwaitingPayment({ page: 1, limit: 10 });

  await assert.rejects(
    service.getTransaction('missing'),
    (error) => error.statusCode === 404 && error.code === 'TRANSACTION_NOT_FOUND',
  );
});
