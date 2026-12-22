import assert from 'node:assert/strict';
import test from 'node:test';
import { createNotificationService } from '../src/modules/notifications/notification.service.js';

const booking = {
  _id: '64b64c0f9f1f1f1f1f1f2222',
  customerId: 'customer-1',
  managerId: 'manager-1',
  bookingStatus: 'completed',
  paymentStatus: 'paid',
};

test('booking notifications are created for customer and manager recipients', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
    async markAsRead() { return null; },
  });

  await service.notifyBookingSubmitted(booking);
  await service.notifyEventProgressUpdated({ ...booking, eventStatus: 'preparation' });
  await service.notifyEventProgressUpdated({ ...booking, eventStatus: 'in_progress' });
  await service.notifyEventProgressUpdated({ ...booking, eventStatus: 'completed' });
  await service.notifyPaymentSuccessful(booking);

  assert.deepEqual(
    created.filter(({ recipientRole }) => recipientRole === 'customer')
      .map(({ type }) => type),
    [
      'booking_submitted',
      'event_preparation_started',
      'event_in_progress',
      'event_completed',
      'payment_successful',
    ],
  );
  assert.deepEqual(
    created.filter(({ recipientRole }) => recipientRole === 'catering-manager')
      .map(({ type }) => type),
    [
      'booking_submitted',
      'event_preparation_started',
      'event_in_progress',
      'event_completed',
      'payment_successful',
    ],
  );
  assert.ok(created
    .filter(({ recipientRole }) => recipientRole === 'customer')
    .every(({ customerId, recipientId, bookingId }) => (
      customerId === booking.customerId
      && recipientId === booking.customerId
      && bookingId === booking._id
    )));
  assert.ok(created.every(({ bookingId, type, eventKey }) => (
    bookingId === booking._id
    && eventKey === `booking:${booking._id}:${type}`
  )));
});

test('repeated events use the same idempotency type', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
  });

  await service.notifyEventProgressUpdated({ ...booking, eventStatus: 'preparation' });
  await service.notifyEventProgressUpdated({ ...booking, eventStatus: 'preparation' });

  assert.equal(created.length, 4);
  assert.ok(created.every(({ eventKey }) => (
    eventKey === `booking:${booking._id}:event_preparation_started`
  )));
});

test('notification ownership checks cover reads and deletes', async () => {
  const service = createNotificationService({
    async markAsRead() { return null; },
    async deleteForRecipient() { return { deletedCount: 0 }; },
  });

  await assert.rejects(
    service.markAsRead('64b64c0f9f1f1f1f1f1f2222', 'customer-1'),
    (error) => error.statusCode === 404 && error.code === 'NOTIFICATION_NOT_FOUND',
  );
  await assert.rejects(
    service.deleteMine('64b64c0f9f1f1f1f1f1f2222', 'customer-1'),
    (error) => error.statusCode === 404 && error.code === 'NOTIFICATION_NOT_FOUND',
  );
});

test('booking cancellations notify the manager and all admins', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
  }, {
    async findAdminIds() {
      return ['admin-1', 'admin-2'];
    },
  });

  await service.notifyBookingCancelled(booking);

  assert.deepEqual(created.map(({ recipientRole, recipientId, type }) => (
    [recipientRole, recipientId, type]
  )), [
    ['catering-manager', 'manager-1', 'booking_cancelled'],
    ['admin', 'admin-1', 'booking_cancelled'],
    ['admin', 'admin-2', 'booking_cancelled'],
  ]);
});

test('payment issues notify admins, and manager applications use event-specific keys', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
  }, {
    async findAdminIds() {
      return ['admin-1'];
    },
  });

  await service.notifyPaymentIssue(booking, 'failed', 'payment-1');
  await service.notifyPaymentIssue(booking, 'cancelled', 'payment-2');
  await service.notifyManagerApplicationSubmitted({
    userId: 'customer-2',
    submittedAt: new Date('2026-01-02T03:04:05.000Z'),
  });

  assert.deepEqual(created.map(({ recipientRole, type }) => [recipientRole, type]), [
    ['admin', 'payment_failed'],
    ['admin', 'payment_expired'],
    ['admin', 'manager_application_submitted'],
  ]);
  assert.deepEqual(created.map(({ eventKey }) => eventKey), [
    'payment:payment-1:payment_failed',
    'payment:payment-2:payment_expired',
    'manager-application:customer-2:submitted:1767323045000',
  ]);
});

test('manager application decisions notify the applicant under their post-decision role', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
  });
  const application = {
    userId: 'customer-3',
    reviewedAt: new Date('2026-03-04T05:06:07.000Z'),
  };

  await service.notifyManagerApplicationDecision(application, 'approved');
  await service.notifyManagerApplicationDecision(application, 'rejected');

  assert.deepEqual(created.map(({ recipientRole, recipientId, type }) => (
    [recipientRole, recipientId, type]
  )), [
    ['catering-manager', 'customer-3', 'manager_application_approved'],
    ['customer', 'customer-3', 'manager_application_rejected'],
  ]);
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

test('refund lifecycle notifications are customer-scoped and idempotent per request', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
  });
  const payment = {
    _id: 'payment-1',
    bookingId: booking._id,
    customerId: booking.customerId,
    refundRequestId: 'refund-request-1',
  };

  await service.notifyRefundInitiated(payment);
  await service.notifyRefundCompleted(payment);
  await service.notifyRefundFailed(payment);

  assert.deepEqual(created.map(({ recipientRole, recipientId, type, eventKey }) => (
    [recipientRole, recipientId, type, eventKey]
  )), [
    ['customer', 'customer-1', 'refund_initiated', 'payment:payment-1:refund:refund-request-1:initiated'],
    ['customer', 'customer-1', 'refund_completed', 'payment:payment-1:refund:refund-request-1:completed'],
    ['customer', 'customer-1', 'refund_failed', 'payment:payment-1:refund:refund-request-1:failed'],
  ]);
  assert.ok(created.every(({ bookingId }) => bookingId === booking._id));
});

test('booking issue notifications target the customer with issue-specific idempotency keys', async () => {
  const created = [];
  const service = createNotificationService({
    async createIfAbsent(data) {
      created.push(data);
      return data;
    },
  });
  const issue = {
    _id: 'issue-1',
    bookingId: booking._id,
    customerId: booking.customerId,
    status: 'Open',
    resolutionMessage: 'The missing items were delivered.',
    statusHistory: [{
      changedAt: new Date('2026-12-02T00:00:00.000Z'),
    }],
  };

  await service.notifyBookingIssueSubmitted(issue);
  await service.notifyBookingIssueStatusChanged({
    ...issue,
    status: 'Under Review',
  });
  await service.notifyBookingIssueStatusChanged({
    ...issue,
    status: 'Resolved',
  });
  await service.notifyBookingIssueStatusChanged({
    ...issue,
    status: 'Dismissed',
  });

  assert.deepEqual(created.map(({ recipientRole, recipientId, type }) => (
    [recipientRole, recipientId, type]
  )), [
    ['customer', 'customer-1', 'booking_issue_submitted'],
    ['customer', 'customer-1', 'booking_issue_under_review'],
    ['customer', 'customer-1', 'booking_issue_resolved'],
    ['customer', 'customer-1', 'booking_issue_dismissed'],
  ]);
  assert.deepEqual(created.map(({ eventKey }) => eventKey), [
    'booking-issue:issue-1:submitted',
    'booking-issue:issue-1:status:Under Review:1796169600000:1',
    'booking-issue:issue-1:status:Resolved:1796169600000:1',
    'booking-issue:issue-1:status:Dismissed:1796169600000:1',
  ]);
  assert.equal(created[2].message, 'Your booking issue has been resolved: The missing items were delivered.');
  assert.ok(created.every(({ bookingId }) => bookingId === booking._id));
});
