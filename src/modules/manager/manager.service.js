import AppError from '../../utils/AppError.js';
import managerPaymentRepository from './manager-payment.repository.js';
import managerRepository from './manager.repository.js';

export function createManagerService(
  repository = managerRepository,
  payments = managerPaymentRepository,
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
