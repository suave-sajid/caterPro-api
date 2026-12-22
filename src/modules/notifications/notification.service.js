import AppError from '../../utils/AppError.js';
import userRepository from '../users/user.repository.js';
import notificationRepository from './notification.repository.js';

export async function notifyWithoutBlocking(notify, reference, logger = console) {
  try {
    await notify(reference);
  } catch (error) {
    logger.error('Could not persist an in-app notification.', {
      referenceId: String(reference?._id ?? reference?.id ?? reference?.userId ?? 'unknown'),
      error,
    });
  }
}

const customerMessages = {
  booking_submitted: 'We received your booking request.',
  booking_confirmed: 'Your booking has been confirmed.',
  booking_rejected: 'Your booking request has been rejected.',
  event_preparation_started: 'Preparation for your event has started.',
  event_in_progress: 'Your event is now in progress.',
  event_completed: 'Your event has been marked as completed.',
  event_progress_updated: 'Your event booking has been marked as completed.',
  payment_successful: 'Payment for your completed booking was successful.',
  booking_issue_submitted: 'Your booking issue has been submitted.',
  booking_issue_under_review: 'Your booking issue is under review.',
};

function stringId(value) {
  return String(value?._id ?? value?.id ?? value);
}

function notificationNotFound() {
  return new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
}

export function createNotificationService(
  repository = notificationRepository,
  users = userRepository,
) {
  async function createForRecipient({
    recipientId,
    recipientRole,
    eventKey,
    type,
    message,
    bookingId,
    applicationId,
  }) {
    return repository.createIfAbsent({
      recipientId: stringId(recipientId),
      recipientRole,
      eventKey,
      type,
      message,
      ...(recipientRole === 'customer'
        ? { customerId: stringId(recipientId) }
        : {}),
      ...(bookingId ? { bookingId } : {}),
      ...(applicationId ? { applicationId: stringId(applicationId) } : {}),
    });
  }

  async function createForBooking(booking, type, recipients) {
    const bookingId = stringId(booking);
    const eventKey = `booking:${bookingId}:${type}`;
    return Promise.all(recipients.map(({ recipientId, recipientRole, message }) => (
      createForRecipient({
        recipientId,
        recipientRole,
        eventKey,
        bookingId,
        type,
        message,
      })
    )));
  }

  async function notifyAdmins(notification) {
    const adminIds = await users.findAdminIds();
    return Promise.all(adminIds.map((recipientId) => createForRecipient({
      ...notification,
      recipientId,
      recipientRole: 'admin',
    })));
  }

  return {
    listMine(query, recipientId, recipientRole = 'customer') {
      return repository.listForRecipient(recipientRole, recipientId, query);
    },

    countUnread(recipientId, recipientRole = 'customer') {
      return repository.countUnreadForRecipient(recipientRole, recipientId);
    },

    async markAsRead(id, recipientId, recipientRole = 'customer') {
      const notification = await repository.markAsRead(id, recipientRole, recipientId);
      if (!notification) throw notificationNotFound();
      return notification;
    },

    markAllAsRead(recipientId, recipientRole = 'customer') {
      return repository.markAllAsRead(recipientRole, recipientId);
    },

    async deleteMine(id, recipientId, recipientRole = 'customer') {
      const result = await repository.deleteForRecipient(id, recipientRole, recipientId);
      if (result.deletedCount === 0) throw notificationNotFound();
      return { deletedCount: result.deletedCount };
    },

    notifyBookingSubmitted(booking) {
      return createForBooking(booking, 'booking_submitted', [
        {
          recipientId: booking.customerId,
          recipientRole: 'customer',
          message: customerMessages.booking_submitted,
        },
        {
          recipientId: booking.managerId,
          recipientRole: 'catering-manager',
          message: 'A new booking request is waiting for your review.',
        },
      ]);
    },

    notifyBookingConfirmed(booking) {
      return createForBooking(booking, 'booking_confirmed', [{
        recipientId: booking.customerId,
        recipientRole: 'customer',
        message: customerMessages.booking_confirmed,
      }]);
    },

    notifyBookingRejected(booking) {
      return createForBooking(booking, 'booking_rejected', [{
        recipientId: booking.customerId,
        recipientRole: 'customer',
        message: customerMessages.booking_rejected,
      }]);
    },

    async notifyBookingCancelled(booking) {
      const [managerNotifications, adminNotifications] = await Promise.all([
        createForBooking(booking, 'booking_cancelled', [{
          recipientId: booking.managerId,
          recipientRole: 'catering-manager',
          message: 'A customer cancelled a booking for your business.',
        }]),
        notifyAdmins({
          eventKey: `booking:${stringId(booking)}:admin_booking_cancelled`,
          bookingId: booking._id,
          type: 'booking_cancelled',
          message: 'A customer cancelled a booking.',
        }),
      ]);
      return [...managerNotifications, ...adminNotifications];
    },

    notifyEventProgressUpdated(booking) {
      const typeByStatus = {
        preparation: 'event_preparation_started',
        in_progress: 'event_in_progress',
        completed: 'event_completed',
      };
      const type = typeByStatus[booking.eventStatus] || 'event_progress_updated';
      return createForBooking(booking, type, [
        {
          recipientId: booking.customerId,
          recipientRole: 'customer',
          message: customerMessages[type],
        },
        {
          recipientId: booking.managerId,
          recipientRole: 'catering-manager',
          message: `Your event status changed to ${
            booking.eventStatus || 'updated'
          }.`,
        },
      ]);
    },

    async notifyPaymentSuccessful(booking) {
      if (booking.bookingStatus !== 'completed' || booking.paymentStatus !== 'paid') {
        throw new AppError(
          'A payment notification requires a completed booking with paid status.',
          409,
          'PAYMENT_NOT_VERIFIED',
        );
      }
      return createForBooking(booking, 'payment_successful', [
        {
          recipientId: booking.customerId,
          recipientRole: 'customer',
          message: customerMessages.payment_successful,
        },
        {
          recipientId: booking.managerId,
          recipientRole: 'catering-manager',
          message: 'A payment for one of your completed bookings was verified.',
        },
      ]);
    },

    async notifyPaymentIssue(booking, paymentStatus, paymentId) {
      const status = paymentStatus === 'cancelled' ? 'expired' : paymentStatus;
      if (!['failed', 'expired'].includes(status)) return [];
      const type = status === 'failed' ? 'payment_failed' : 'payment_expired';
      return notifyAdmins({
        eventKey: `payment:${stringId(paymentId || booking)}:${type}`,
        bookingId: booking._id,
        type,
        message: status === 'failed'
          ? 'A checkout payment failed.'
          : 'A checkout session expired before payment.',
      });
    },

    notifyRefundInitiated(payment) {
      return createForRecipient({
        recipientId: payment.customerId,
        recipientRole: 'customer',
        bookingId: payment.bookingId,
        eventKey: `payment:${stringId(payment)}:refund:${payment.refundRequestId}:initiated`,
        type: 'refund_initiated',
        message: 'Your refund has been initiated and is being processed.',
      });
    },

    notifyRefundCompleted(payment) {
      return createForRecipient({
        recipientId: payment.customerId,
        recipientRole: 'customer',
        bookingId: payment.bookingId,
        eventKey: `payment:${stringId(payment)}:refund:${payment.refundRequestId}:completed`,
        type: 'refund_completed',
        message: 'Your refund was completed and returned to your original payment method.',
      });
    },

    notifyRefundFailed(payment) {
      return createForRecipient({
        recipientId: payment.customerId,
        recipientRole: 'customer',
        bookingId: payment.bookingId,
        eventKey: `payment:${stringId(payment)}:refund:${payment.refundRequestId}:failed`,
        type: 'refund_failed',
        message: 'Your refund could not be completed. Please contact CaterPro support.',
      });
    },

    notifyBookingIssueSubmitted(issue) {
      return createForRecipient({
        recipientId: issue.customerId,
        recipientRole: 'customer',
        bookingId: issue.bookingId,
        eventKey: `booking-issue:${stringId(issue)}:submitted`,
        type: 'booking_issue_submitted',
        message: customerMessages.booking_issue_submitted,
      });
    },

    notifyBookingIssueStatusChanged(issue) {
      const typeByStatus = {
        'Under Review': 'booking_issue_under_review',
        Resolved: 'booking_issue_resolved',
        Dismissed: 'booking_issue_dismissed',
      };
      const type = typeByStatus[issue.status];
      if (!type) return Promise.resolve(null);

      const latestChange = issue.statusHistory?.at(-1);
      const changedAt = new Date(
        latestChange?.changedAt ?? issue.updatedAt ?? Date.now(),
      ).getTime();
      const historyLength = issue.statusHistory?.length ?? 0;
      const message = issue.status === 'Resolved'
        ? `Your booking issue has been resolved: ${issue.resolutionMessage}`
        : issue.status === 'Dismissed'
          ? `Your booking issue was dismissed: ${issue.resolutionMessage}`
          : customerMessages[type];

      return createForRecipient({
        recipientId: issue.customerId,
        recipientRole: 'customer',
        bookingId: issue.bookingId,
        eventKey: `booking-issue:${stringId(issue)}:status:${issue.status}:${changedAt}:${historyLength}`,
        type,
        message: message.slice(0, 300),
      });
    },

    notifyManagerApplicationSubmitted(application) {
      const submittedAt = new Date(application.submittedAt).getTime();
      const eventKey = `manager-application:${stringId(application.userId)}:submitted:${submittedAt}`;
      return notifyAdmins({
        eventKey,
        applicationId: application.userId,
        type: 'manager_application_submitted',
        message: `${application.name || 'A customer'} applied to become a catering manager.`,
      });
    },

    notifyManagerApplicationDecision(application, decision) {
      const approved = decision === 'approved';
      const recipientRole = approved ? 'catering-manager' : 'customer';
      const type = approved
        ? 'manager_application_approved'
        : 'manager_application_rejected';
      const reviewedAt = new Date(application.reviewedAt).getTime();
      return createForRecipient({
        recipientId: application.userId,
        recipientRole,
        eventKey: `manager-application:${stringId(application.userId)}:${decision}:${reviewedAt}`,
        applicationId: application.userId,
        type,
        message: approved
          ? 'Your catering manager application was approved.'
          : 'Your catering manager application was not approved.',
      });
    },
  };
}

export default createNotificationService();
