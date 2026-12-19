import AppError from '../../utils/AppError.js';
import categoryRepository from '../categories/category.repository.js';
import packageRepository from '../packages/package.repository.js';
import notificationService from '../notifications/notification.service.js';
import userRepository from '../users/user.repository.js';
import bookingRepository from './booking.repository.js';

const cancellableStatuses = ['pending', 'confirmed'];

function notFound() {
  return new AppError('Booking not found.', 404, 'BOOKING_NOT_FOUND');
}

function invalidTransition() {
  return new AppError(
    'The booking cannot transition from its current status.',
    409,
    'INVALID_BOOKING_TRANSITION',
  );
}

export function createBookingService({
  bookings = bookingRepository,
  packages = packageRepository,
  categories = categoryRepository,
  users = userRepository,
  notifications = notificationService,
} = {}) {
  async function transitionForManager(id, managerId, currentStatus, changes) {
    const booking = await bookings.findForManager(id, managerId);
    if (!booking) throw notFound();
    if (booking.bookingStatus !== currentStatus) throw invalidTransition();

    const updated = await bookings.updateStatus(
      id,
      { managerId },
      [currentStatus],
      changes,
    );
    if (!updated) throw invalidTransition();
    if (changes.bookingStatus === 'confirmed') {
      await notifications.notifyBookingConfirmed(updated);
    } else if (changes.bookingStatus === 'rejected') {
      await notifications.notifyBookingRejected(updated);
    } else if (changes.bookingStatus === 'completed') {
      await notifications.notifyEventProgressUpdated(updated);
    }
    return updated;
  }

  return {
    async create(input, customerId) {
      const eventTimestamp = new Date(input.eventDate).getTime();
      if (!Number.isFinite(eventTimestamp) || eventTimestamp <= Date.now()) {
        throw new AppError('Event date must be in the future.', 400, 'INVALID_EVENT_DATE');
      }

      const cateringPackage = await packages.findById(input.packageId);
      if (
        !cateringPackage
        || cateringPackage.status !== 'published'
        || !await categories.findActiveById(String(cateringPackage.categoryId))
      ) {
        throw new AppError(
          'The selected package is not available for booking.',
          409,
          'PACKAGE_UNAVAILABLE',
        );
      }

      if (input.guestCount < cateringPackage.minimumGuestCount) {
        throw new AppError(
          `This package requires at least ${cateringPackage.minimumGuestCount} guests.`,
          400,
          'MINIMUM_GUEST_COUNT_NOT_MET',
        );
      }

      return bookings.create({
        customerId,
        managerId: cateringPackage.managerId,
        packageId: cateringPackage._id,
        eventDate: input.eventDate,
        eventLocation: input.eventLocation,
        guestCount: input.guestCount,
        totalPrice: cateringPackage.pricePerPerson * input.guestCount,
        specialRequests: input.specialRequests,
        bookingStatus: 'pending',
        paymentStatus: 'not_due',
      });
    },

    listMine(query, customerId) {
      return bookings.listForCustomer(customerId, query);
    },

    async getMineById(id, customerId) {
      const booking = await bookings.findForCustomer(id, customerId);
      if (!booking) throw notFound();
      return booking;
    },

    async cancel(id, customerId) {
      const booking = await bookings.findForCustomer(id, customerId);
      if (!booking) throw notFound();
      if (
        !cancellableStatuses.includes(booking.bookingStatus)
        || new Date(booking.eventDate).getTime() <= Date.now()
      ) {
        throw invalidTransition();
      }

      const cancelled = await bookings.updateStatus(
        id,
        { customerId },
        cancellableStatuses,
        { bookingStatus: 'cancelled' },
      );
      if (!cancelled) throw invalidTransition();
      return cancelled;
    },

    listReceived(query, managerId) {
      return bookings.listForManager(managerId, query);
    },

    async listAdmin(query) {
      if (query.search) {
        const [participants, packageIds] = await Promise.all([
          users.findBookingParticipantIdsBySearch(query.search),
          packages.findIdsBySearch(query.search),
        ]);
        return bookings.listAdmin(query, {
          ...participants,
          packageIds,
          bookingId: query.search,
        });
      }

      const customerIds = query.customerName
        ? await users.findCustomerIdsByName(query.customerName)
        : undefined;
      return bookings.listAdmin(query, customerIds);
    },

    async getAdminById(id) {
      const booking = await bookings.findAdminDetails(id);
      if (!booking) throw notFound();
      return booking;
    },

    async confirm(id, managerId) {
      return transitionForManager(id, managerId, 'pending', {
        bookingStatus: 'confirmed',
      });
    },

    async reject(id, managerId) {
      return transitionForManager(id, managerId, 'pending', {
        bookingStatus: 'rejected',
      });
    },

    async complete(id, managerId) {
      return transitionForManager(id, managerId, 'confirmed', {
        bookingStatus: 'completed',
        paymentStatus: 'due',
      });
    },

    listAll(query) {
      return bookings.listAll(query);
    },
  };
}

export default createBookingService();
