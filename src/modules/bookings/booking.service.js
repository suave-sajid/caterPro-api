import AppError from '../../utils/AppError.js';
import categoryRepository from '../categories/category.repository.js';
import packageRepository from '../packages/package.repository.js';
import notificationService, {
  notifyWithoutBlocking,
} from '../notifications/notification.service.js';
import userRepository from '../users/user.repository.js';
import bookingRepository from './booking.repository.js';

const cancellableStatuses = ['pending', 'confirmed'];
const nextEventStatuses = {
  confirmed: 'preparation',
  preparation: 'in_progress',
  in_progress: 'completed',
};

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

function managerBookingView(booking) {
  const specialRequests = booking.specialRequests ?? '';
  const requestLines = specialRequests.split(/\r?\n/);
  const eventTypeLine = requestLines.findIndex((line) => /^\s*Event type:\s*/i.test(line));
  const eventType = eventTypeLine === -1
    ? 'Not specified'
    : requestLines[eventTypeLine].replace(/^\s*Event type:\s*/i, '').trim() || 'Not specified';

  return {
    ...booking,
    eventType,
    specialRequirements: requestLines
      .filter((_line, index) => index !== eventTypeLine)
      .join('\n')
      .trim(),
    eventStatus: booking.eventStatus
      ?? (['confirmed', 'completed'].includes(booking.bookingStatus)
        ? booking.bookingStatus
        : null),
    pricePerPerson: booking.pricePerPerson
      ?? (booking.guestCount > 0 ? booking.totalPrice / booking.guestCount : null),
  };
}

export function createBookingService({
  bookings = bookingRepository,
  packages = packageRepository,
  categories = categoryRepository,
  users = userRepository,
  notifications = notificationService,
  logger = console,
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
      await notifyWithoutBlocking(
        (value) => notifications.notifyBookingConfirmed(value),
        updated,
        logger,
      );
    } else if (changes.bookingStatus === 'rejected') {
      await notifyWithoutBlocking(
        (value) => notifications.notifyBookingRejected(value),
        updated,
        logger,
      );
    }
    return updated;
  }

  async function changeEventProgress(id, managerId, nextEventStatus) {
    const booking = await bookings.findForManager(id, managerId);
    if (!booking) throw notFound();

    const currentEventStatus = booking.eventStatus ?? booking.bookingStatus;
    if (nextEventStatuses[currentEventStatus] !== nextEventStatus) {
      throw invalidTransition();
    }

    const changes = { eventStatus: nextEventStatus };
    if (nextEventStatus === 'completed') {
      changes.bookingStatus = 'completed';
      changes.paymentStatus = 'due';
    }

    const updated = await bookings.updateEventProgress(
      id,
      managerId,
      currentEventStatus,
      changes,
    );
    if (!updated) throw invalidTransition();
    await notifyWithoutBlocking(
      (value) => notifications.notifyEventProgressUpdated(value),
      updated,
      logger,
    );
    return managerBookingView(updated);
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

      const booking = await bookings.create({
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
      await notifyWithoutBlocking(
        (value) => notifications.notifyBookingSubmitted(value),
        booking,
        logger,
      );
      return booking;
    },

    listMine(query, customerId) {
      return bookings.listForCustomer(customerId, query);
    },

    listUpcomingMine(query, customerId) {
      return bookings.listUpcomingForCustomer(customerId, query);
    },

    async getMineById(id, customerId) {
      const booking = await bookings.findCustomerDetails(id, customerId);
      if (!booking) throw notFound();
      return booking;
    },

    async cancel(id, customerId) {
      const booking = await bookings.findForCustomer(id, customerId);
      if (!booking) throw notFound();
      if (
        !cancellableStatuses.includes(booking.bookingStatus)
        || booking.paymentStatus === 'paid'
        || new Date(booking.eventDate).getTime() <= Date.now()
      ) {
        throw invalidTransition();
      }

      const cancelled = await bookings.cancelForCustomer(
        id,
        customerId,
        new Date(),
      );
      if (!cancelled) throw invalidTransition();
      await notifyWithoutBlocking(
        (value) => notifications.notifyBookingCancelled(value),
        cancelled,
        logger,
      );
      return cancelled;
    },

    async listReceived(query, managerId) {
      const customerIds = query.search
        ? await users.findCustomerIdsByName(query.search)
        : undefined;
      const filters = customerIds === undefined
        ? query
        : { ...query, customerIds };
      const result = await bookings.listForManager(managerId, filters);
      return {
        ...result,
        items: result.items.map(managerBookingView),
      };
    },

    async getReceivedById(id, managerId) {
      const booking = await bookings.findManagerDetails(id, managerId);
      if (!booking) throw notFound();
      return managerBookingView(booking);
    },

    async listEvents(query, managerId) {
      let searchMatches;
      if (query.search) {
        const [customerIds, packageIds] = await Promise.all([
          users.findCustomerIdsByName(query.search),
          packages.findIdsBySearch(query.search),
        ]);
        searchMatches = {
          customerIds,
          packageIds,
          search: query.search,
        };
      }

      const result = await bookings.listManagerEvents(
        managerId,
        query,
        searchMatches,
      );
      return {
        ...result,
        items: result.items.map(managerBookingView),
      };
    },

    async getEventById(id, managerId) {
      const booking = await bookings.findManagerEventDetails(id, managerId);
      if (!booking) throw notFound();
      return managerBookingView(booking);
    },

    updateEventProgress(id, managerId, nextEventStatus) {
      return changeEventProgress(id, managerId, nextEventStatus);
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
        eventStatus: 'confirmed',
      });
    },

    async reject(id, managerId) {
      return transitionForManager(id, managerId, 'pending', {
        bookingStatus: 'rejected',
      });
    },

    async complete(id, managerId) {
      return changeEventProgress(id, managerId, 'completed');
    },

    listAll(query) {
      return bookings.listAll(query);
    },
  };
}

export default createBookingService();
