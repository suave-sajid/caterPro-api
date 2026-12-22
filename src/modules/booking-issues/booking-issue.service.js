import AppError from '../../utils/AppError.js';
import bookingRepository from '../bookings/booking.repository.js';
import notificationService, {
  notifyWithoutBlocking,
} from '../notifications/notification.service.js';
import bookingIssueRepository from './booking-issue.repository.js';

const reportableEventStatuses = [
  'confirmed',
  'preparation',
  'in_progress',
  'completed',
];
const activeIssueStatuses = ['Open', 'Under Review'];
const resolutionStatuses = ['Resolved', 'Dismissed'];
const notifiedStatuses = ['Under Review', 'Resolved', 'Dismissed'];

function issueNotFound() {
  return new AppError('Booking issue not found.', 404, 'BOOKING_ISSUE_NOT_FOUND');
}

function activeIssueConflict() {
  return new AppError(
    'An active issue already exists for this booking.',
    409,
    'ACTIVE_BOOKING_ISSUE_EXISTS',
  );
}

function isActiveIssueDuplicate(error) {
  return error?.code === 11000
    && (error.keyPattern?.activeBookingId || error.keyValue?.activeBookingId);
}

function toId(value) {
  if (value?._id != null) return String(value._id);
  if (typeof value?.id === 'string') return value.id;
  return String(value);
}

function toCustomerIssue(issue) {
  return {
    id: toId(issue),
    bookingId: toId(issue.bookingId),
    customerId: issue.customerId,
    managerId: issue.managerId,
    type: issue.type,
    description: issue.description,
    status: issue.status,
    resolutionMessage: issue.resolutionMessage ?? null,
    statusHistory: (issue.statusHistory ?? []).map((entry) => ({
      fromStatus: entry.fromStatus ?? null,
      toStatus: entry.toStatus,
      changedByRole: entry.changedByRole,
      changedAt: entry.changedAt,
      resolutionMessage: entry.resolutionMessage ?? null,
    })),
    createdAt: issue.createdAt ?? null,
    updatedAt: issue.updatedAt ?? null,
  };
}

function toAdminIssue(issue) {
  const issueObject = typeof issue.toObject === 'function' ? issue.toObject() : issue;
  const { activeBookingId: _activeBookingId, ...visibleIssue } = issueObject;
  return {
    ...visibleIssue,
    id: toId(issue),
    bookingId: toId(issue.bookingId),
  };
}

export function createBookingIssueService({
  issues = bookingIssueRepository,
  bookings = bookingRepository,
  notifications = notificationService,
  logger = console,
  clock = () => new Date(),
} = {}) {
  return {
    async create(input, customerId) {
      const booking = await bookings.findForCustomer(input.bookingId, customerId);
      if (!booking) {
        throw new AppError('Booking not found.', 404, 'BOOKING_NOT_FOUND');
      }
      if (
        !['confirmed', 'completed'].includes(booking.bookingStatus)
        && !reportableEventStatuses.includes(booking.eventStatus)
      ) {
        throw new AppError(
          'An issue can be reported only for a confirmed or active booking.',
          409,
          'BOOKING_NOT_REPORTABLE',
        );
      }

      const bookingId = booking._id ?? input.bookingId;
      if (await issues.findActiveForBooking(bookingId)) {
        throw activeIssueConflict();
      }

      const now = clock();
      let issue;
      try {
        issue = await issues.create({
          bookingId,
          customerId,
          managerId: booking.managerId,
          type: input.type,
          description: input.description,
          status: 'Open',
          activeBookingId: bookingId,
          statusHistory: [{
            fromStatus: null,
            toStatus: 'Open',
            changedBy: customerId,
            changedByRole: 'customer',
            changedAt: now,
          }],
        });
      } catch (error) {
        if (isActiveIssueDuplicate(error)) throw activeIssueConflict();
        throw error;
      }

      await notifyWithoutBlocking(
        (value) => notifications.notifyBookingIssueSubmitted(value),
        issue,
        logger,
      );
      return toCustomerIssue(issue);
    },

    async listMine(query, customerId) {
      const result = await issues.listForCustomer(customerId, query);
      return {
        ...result,
        items: result.items.map(toCustomerIssue),
      };
    },

    async getMineById(id, customerId) {
      const issue = await issues.findForCustomer(id, customerId);
      if (!issue) throw issueNotFound();
      return toCustomerIssue(issue);
    },

    listForAdmin(query) {
      return issues.listForAdmin(query).then((result) => ({
        ...result,
        items: result.items.map(toAdminIssue),
      }));
    },

    getSummary() {
      return issues.summary();
    },

    async getForAdmin(id) {
      const issue = await issues.findById(id);
      if (!issue) throw issueNotFound();
      return toAdminIssue(issue);
    },

    async updateStatus(id, changes, adminId) {
      const existing = await issues.findById(id);
      if (!existing) throw issueNotFound();
      if (
        resolutionStatuses.includes(changes.status)
        && !changes.resolutionMessage?.trim()
      ) {
        throw new AppError(
          'A resolution message is required for Resolved or Dismissed issues.',
          400,
          'RESOLUTION_MESSAGE_REQUIRED',
        );
      }
      if (existing.status === changes.status) {
        throw new AppError(
          'The booking issue already has this status.',
          409,
          'BOOKING_ISSUE_STATUS_UNCHANGED',
        );
      }

      const now = clock();
      const isClosed = resolutionStatuses.includes(changes.status);
      const update = {
        $set: {
          status: changes.status,
          ...(isClosed ? {
            resolutionMessage: changes.resolutionMessage,
            resolvedBy: adminId,
            resolvedAt: now,
          } : {}),
          ...(activeIssueStatuses.includes(changes.status)
            ? { activeBookingId: existing.bookingId }
            : {}),
        },
        $push: {
          statusHistory: {
            fromStatus: existing.status,
            toStatus: changes.status,
            changedBy: adminId,
            changedByRole: 'admin',
            changedAt: now,
            resolutionMessage: changes.resolutionMessage ?? null,
          },
        },
        ...(!isClosed ? {
          $unset: {
            resolutionMessage: 1,
            resolvedBy: 1,
            resolvedAt: 1,
          },
        } : {}),
        ...(!activeIssueStatuses.includes(changes.status)
          ? { $unset: { activeBookingId: 1 } }
          : {}),
      };

      let issue;
      try {
        issue = await issues.updateStatus(id, existing.status, update);
      } catch (error) {
        if (isActiveIssueDuplicate(error)) throw activeIssueConflict();
        throw error;
      }
      if (!issue) {
        const current = await issues.findById(id);
        if (!current) throw issueNotFound();
        throw new AppError(
          'The booking issue changed before this update was applied.',
          409,
          'BOOKING_ISSUE_STATUS_CONFLICT',
        );
      }

      if (notifiedStatuses.includes(changes.status)) {
        await notifyWithoutBlocking(
          (value) => notifications.notifyBookingIssueStatusChanged(value),
          issue,
          logger,
        );
      }
      return toAdminIssue(issue);
    },

    async updateNotes(id, adminNotes) {
      const issue = await issues.updateNotes(id, adminNotes);
      if (!issue) throw issueNotFound();
      return toAdminIssue(issue);
    },
  };
}

export default createBookingIssueService();
