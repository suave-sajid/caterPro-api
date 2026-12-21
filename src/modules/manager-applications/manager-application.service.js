import AppError from '../../utils/AppError.js';
import notificationService, {
  notifyWithoutBlocking,
} from '../notifications/notification.service.js';
import userRepository, { customerRoles } from '../users/user.repository.js';

function toApplicationView(application) {
  if (!application) return null;
  return {
    userId: String(application.id ?? application._id),
    name: typeof application.name === 'string' ? application.name : null,
    email: typeof application.email === 'string' ? application.email : null,
    status: application.managerApplicationStatus,
    businessName: application.managerApplicationBusinessName || '',
    businessDescription: application.managerApplicationBusinessDescription || '',
    businessContactNumber: application.managerApplicationBusinessContactNumber || '',
    businessAddress: application.managerApplicationBusinessAddress || '',
    submittedAt: application.managerApplicationSubmittedAt ?? null,
    reviewedAt: application.managerApplicationReviewedAt ?? null,
  };
}

function applicationNotFound() {
  return new AppError(
    'Manager application not found.',
    404,
    'MANAGER_APPLICATION_NOT_FOUND',
  );
}

export function createManagerApplicationService({
  users = userRepository,
  notifications = notificationService,
  logger = console,
} = {}) {
  return {
    async getMine(userId) {
      return toApplicationView(await users.findManagerApplicationByUser(userId));
    },

    async submit(userId, input) {
      const user = await users.findById(userId);
      if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
      if (!customerRoles.includes(user.role) || user.banned === true) {
        throw new AppError(
          'Only active customer accounts can apply to become managers.',
          409,
          'MANAGER_APPLICATION_NOT_ALLOWED',
        );
      }

      const current = await users.findManagerApplicationByUser(userId);
      if (current?.managerApplicationStatus === 'pending') {
        throw new AppError(
          'Your manager application is already under review.',
          409,
          'MANAGER_APPLICATION_PENDING',
        );
      }

      const application = await users.submitManagerApplication(userId, input);
      if (!application) {
        throw new AppError(
          'The manager application could not be submitted. Please refresh and try again.',
          409,
          'MANAGER_APPLICATION_CONFLICT',
        );
      }

      await notifyWithoutBlocking(
        (value) => notifications.notifyManagerApplicationSubmitted(value),
        {
          ...application,
          userId,
          name: user.name,
          submittedAt: application.managerApplicationSubmittedAt,
        },
        logger,
      );
      return toApplicationView(application);
    },

    async listForAdmin(query) {
      const result = await users.listManagerApplications(query);
      return {
        ...result,
        items: result.items.map(toApplicationView),
      };
    },

    async review(userId, decision, reviewerId) {
      const application = await users.reviewManagerApplication(
        userId,
        decision,
        reviewerId,
      );
      if (!application) {
        const current = await users.findManagerApplicationByUser(userId);
        if (!current) throw applicationNotFound();
        throw new AppError(
          'This manager application has already been reviewed.',
          409,
          'MANAGER_APPLICATION_ALREADY_REVIEWED',
        );
      }

      const result = {
        ...application,
        userId: String(application.id ?? application._id),
        status: application.managerApplicationStatus,
        reviewedAt: application.managerApplicationReviewedAt,
      };
      await notifyWithoutBlocking(
        (value) => notifications.notifyManagerApplicationDecision(value, decision),
        result,
        logger,
      );
      return toApplicationView(application);
    },
  };
}

export default createManagerApplicationService();
