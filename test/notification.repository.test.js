import assert from 'node:assert/strict';
import test from 'node:test';
import Notification from '../src/modules/notifications/notification.model.js';
import { buildNotificationRecipientFilter } from '../src/modules/notifications/notification.repository.js';

test('notification recipient filters isolate managers and admins by role and account', () => {
  assert.deepEqual(
    buildNotificationRecipientFilter('catering-manager', 'manager-1'),
    { recipientRole: 'catering-manager', recipientId: 'manager-1' },
  );
  assert.deepEqual(
    buildNotificationRecipientFilter('admin', 'admin-1'),
    { recipientRole: 'admin', recipientId: 'admin-1' },
  );
});

test('customer filters include legacy notifications while new records remain role-scoped', () => {
  assert.deepEqual(
    buildNotificationRecipientFilter('customer', 'customer-1'),
    {
      $or: [
        { recipientRole: 'customer', recipientId: 'customer-1' },
        { customerId: 'customer-1', recipientRole: { $exists: false } },
      ],
    },
  );
});

test('notification indexes support per-recipient idempotency instead of one record per booking/type', () => {
  const indexes = Notification.schema.indexes();
  assert.ok(indexes.some(([keys, options]) => (
    keys.recipientRole === 1
    && keys.recipientId === 1
    && keys.eventKey === 1
    && options.unique === true
  )));
  assert.equal(indexes.some(([keys, options]) => (
    keys.bookingId === 1 && keys.type === 1 && options.unique === true
  )), false);
});
