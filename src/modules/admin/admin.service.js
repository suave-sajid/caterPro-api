import AppError from '../../utils/AppError.js';
import bookingRepository from '../bookings/booking.repository.js';
import categoryService from '../categories/category.service.js';
import packageRepository from '../packages/package.repository.js';
import userRepository, { customerRoles } from '../users/user.repository.js';
import paymentService from '../payments/payment.service.js';
import adminRepository from './admin.repository.js';

function toAdminCustomer(user, totalBookings) {
  return {
    id: String(user.id ?? user._id),
    name: typeof user.name === 'string' ? user.name : null,
    email: typeof user.email === 'string' ? user.email : null,
    image: typeof user.image === 'string' ? user.image : null,
    createdAt: user.createdAt ?? null,
    active: user.banned !== true,
    ...(totalBookings === undefined ? {} : { totalBookings }),
  };
}

export function createAdminService({
  admin = adminRepository,
  bookings = bookingRepository,
  users = userRepository,
  packages = packageRepository,
  categories = categoryService,
  payments = paymentService,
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

    listCategories() {
      return categories.listAll();
    },

    getTransactionSummary() {
      return admin.transactionSummary();
    },

    async listTransactions(query) {
      if (!query.search) return bookings.listTransactions(query);

      const [participants, packageIds] = await Promise.all([
        users.findBookingParticipantIdsBySearch(query.search),
        packages.findIdsBySearch(query.search),
      ]);
      return bookings.listTransactions(query, {
        customerIds: participants.customerIds,
        packageIds,
        bookingId: query.search,
      });
    },

    async getTransaction(id) {
      const transaction = await bookings.findTransactionDetails(id);
      if (!transaction) {
        throw new AppError('Transaction not found.', 404, 'TRANSACTION_NOT_FOUND');
      }
      return transaction;
    },

    requestRefund(id, reason, adminId) {
      return payments.requestRefund(id, reason, adminId);
    },

    listAwaitingPayment(query) {
      return bookings.listAwaitingPayment(query);
    },

    async listCustomers(query) {
      const result = await users.list({ ...query, role: 'customer' });
      const customerIds = result.items.map((user) => String(user.id ?? user._id));
      const bookingCounts = await bookings.countByCustomerIds(customerIds);
      const countsByCustomerId = new Map(
        bookingCounts.map(({ _id, totalBookings }) => [
          String(_id),
          totalBookings,
        ]),
      );

      return {
        ...result,
        items: result.items.map((user) => {
          const id = String(user.id ?? user._id);
          return toAdminCustomer(user, countsByCustomerId.get(id) ?? 0);
        }),
      };
    },

    async getCustomerDetails(id, pagination) {
      const user = await users.findById(id);
      if (!user || !customerRoles.includes(user.role)) {
        throw new AppError('Customer not found.', 404, 'CUSTOMER_NOT_FOUND');
      }

      const customerId = String(user.id ?? user._id);
      const bookingHistory = await bookings.listCustomerHistory(
        customerId,
        pagination,
      );
      const totalBookings = bookingHistory.pagination.totalCount;

      return {
        customer: toAdminCustomer(user, totalBookings),
        bookingHistory,
      };
    },
  };
}

export default createAdminService();
