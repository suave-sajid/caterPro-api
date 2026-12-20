import AppError from '../../utils/AppError.js';
import managerPaymentRepository from './manager-payment.repository.js';
import managerRepository from './manager.repository.js';
import userRepository from '../users/user.repository.js';

function managerNotFound() {
  return new AppError('Manager profile not found.', 404, 'MANAGER_NOT_FOUND');
}

function toManagerProfile(user) {
  return {
    id: String(user.id ?? user._id),
    name: typeof user.name === 'string' ? user.name : null,
    email: typeof user.email === 'string' ? user.email : null,
    image: typeof user.image === 'string' ? user.image : null,
    role: typeof user.role === 'string' ? user.role : null,
    businessName: typeof user.businessName === 'string' ? user.businessName : '',
    businessDescription: typeof user.businessDescription === 'string'
      ? user.businessDescription
      : '',
    businessContactNumber: typeof user.businessContactNumber === 'string'
      ? user.businessContactNumber
      : '',
    businessAddress: typeof user.businessAddress === 'string'
      ? user.businessAddress
      : '',
    businessImage: typeof user.businessImage === 'string'
      ? user.businessImage
      : null,
    createdAt: user.createdAt ?? null,
    updatedAt: user.updatedAt ?? null,
  };
}

export function createManagerService(
  repository = managerRepository,
  payments = managerPaymentRepository,
  users = userRepository,
) {
  function requireManagerId(managerId) {
    if (typeof managerId !== 'string' || managerId.length === 0) {
      throw new AppError('Authentication is required.', 401, 'UNAUTHENTICATED');
    }
  }

  return {
    getOverview(managerId) {
      requireManagerId(managerId);
      return repository.overview(managerId);
    },

    async getProfile(managerId) {
      requireManagerId(managerId);
      const user = await users.findManagerProfileById(managerId);
      if (!user) throw managerNotFound();
      return toManagerProfile(user);
    },

    async updateProfile(managerId, changes) {
      requireManagerId(managerId);
      const user = await users.updateManagerProfile(managerId, changes);
      if (!user) throw managerNotFound();
      return toManagerProfile(user);
    },

    listPayments(query, managerId) {
      requireManagerId(managerId);
      return payments.listPayments(managerId, query);
    },

    getPaymentSummary(managerId) {
      requireManagerId(managerId);
      return payments.summary(managerId);
    },

    listPendingPayments(query, managerId) {
      requireManagerId(managerId);
      return payments.listPendingPayments(managerId, query);
    },

    async getPayment(id, managerId) {
      requireManagerId(managerId);
      const payment = await payments.findPaymentDetails(id, managerId);
      if (!payment) {
        throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
      }
      return payment;
    },
  };
}

export default createManagerService();
