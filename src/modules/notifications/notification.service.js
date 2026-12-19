import AppError from '../../utils/AppError.js';
import notificationRepository from './notification.repository.js';

const messages = {
  booking_confirmed: 'Your booking has been confirmed.',
  booking_rejected: 'Your booking request has been rejected.',
  event_progress_updated: 'Your event booking has been marked as completed.',
  payment_successful: 'Payment for your completed booking was successful.',
};

function notificationNotFound() {
  return new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
}

export function createNotificationService(repository = notificationRepository) {
  async function createForBooking(booking, type) {
    return repository.createIfAbsent({
      customerId: booking.customerId,
      bookingId: booking._id,
      type,
      message: messages[type],
    });
  }

  return {
    listMine(query, customerId) {
      return repository.listForCustomer(customerId, query);
    },

    async markAsRead(id, customerId) {
      const notification = await repository.markAsRead(id, customerId);
      if (!notification) throw notificationNotFound();
      return notification;
    },

    markAllAsRead(customerId) {
      return repository.markAllAsRead(customerId);
    },

    notifyBookingConfirmed(booking) {
      return createForBooking(booking, 'booking_confirmed');
    },

    notifyBookingRejected(booking) {
      return createForBooking(booking, 'booking_rejected');
    },

    notifyEventProgressUpdated(booking) {
      return createForBooking(booking, 'event_progress_updated');
    },

    async notifyPaymentSuccessful(booking) {
      if (booking.bookingStatus !== 'completed' || booking.paymentStatus !== 'paid') {
        throw new AppError(
          'A payment notification requires a completed booking with paid status.',
          409,
          'PAYMENT_NOT_VERIFIED',
        );
      }
      return createForBooking(booking, 'payment_successful');
    },
  };
}

export default createNotificationService();
