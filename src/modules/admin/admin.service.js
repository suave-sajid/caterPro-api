import AppError from '../../utils/AppError.js';
import bookingRepository from '../bookings/booking.repository.js';
import adminRepository from './admin.repository.js';

export function createAdminService({
  admin = adminRepository,
  bookings = bookingRepository,
} = {}) {
  return {
    getDashboardSummary() {
      return admin.dashboardSummary();
    },

    getOverview() {
      return admin.overview();
    },

    getAnalytics() {
      return admin.analytics();
    },

    listTransactions(query) {
      return bookings.listTransactions(query);
    },

    async getTransaction(id) {
      const booking = await bookings.findForAdmin(id);
      if (!booking) throw new AppError('Transaction not found.', 404, 'TRANSACTION_NOT_FOUND');
      return booking;
    },

    listAwaitingPayment(query) {
      return bookings.listAwaitingPayment(query);
    },
  };
}

export default createAdminService();
