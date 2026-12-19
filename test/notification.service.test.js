import assert from 'node:assert/strict';
import test from 'node:test';
import { createNotificationService } from '../src/modules/notifications/notification.service.js';

const booking = {
  _id: '64b64c0f9f1f1f1f1f1f2222',
  customerId: 'customer-1',
  bookingStatus: 'completed',
  paymentStatus: 'paid',
};

test('booking notifications are idempotently created with customer ownership', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
    async markAsRead() { return null; },
  });

  await service.notifyBookingConfirmed(booking);
  await service.notifyBookingRejected(booking);
  await service.notifyEventProgressUpdated(booking);
  await service.notifyPaymentSuccessful(booking);

  assert.deepEqual(created.map(({ type }) => type), [
    'booking_confirmed',
    'booking_rejected',
    'event_progress_updated',
    'payment_successful',
  ]);
  assert.ok(created.every(({ customerId, bookingId }) => (
    customerId === booking.customerId && bookingId === booking._id
  )));
});

test('payment-success notifications require a completed booking marked paid', async () => {
  const service = createNotificationService({
    async createIfAbsent() {
      assert.fail('unverified payment must not create a notification');
    },
  });

  await assert.rejects(
    service.notifyPaymentSuccessful({ ...booking, paymentStatus: 'due' }),
    (error) => error.code === 'PAYMENT_NOT_VERIFIED',
  );
  await assert.rejects(
    service.notifyPaymentSuccessful({ ...booking, bookingStatus: 'confirmed' }),
    (error) => error.code === 'PAYMENT_NOT_VERIFIED',
  );
});

test('marking an unknown or another customer notification returns not found', async () => {
  const service = createNotificationService({
    async markAsRead() { return null; },
  });

  await assert.rejects(
    service.markAsRead('64b64c0f9f1f1f1f1f1f2222', 'customer-1'),
    (error) => error.statusCode === 404 && error.code === 'NOTIFICATION_NOT_FOUND',
  );
});
