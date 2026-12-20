import AppError from '../../utils/AppError.js';
import bookingRepository from '../bookings/booking.repository.js';
import userRepository from '../users/user.repository.js';

function customerNotFound() {
  return new AppError('Customer not found.', 404, 'CUSTOMER_NOT_FOUND');
}

function toCustomerProfile(user) {
  return {
    id: String(user.id ?? user._id),
    name: typeof user.name === 'string' ? user.name : null,
    email: typeof user.email === 'string' ? user.email : null,
    image: typeof user.image === 'string' ? user.image : null,
    phoneNumber: typeof user.phoneNumber === 'string' ? user.phoneNumber : '',
    address: typeof user.address === 'string' ? user.address : '',
    createdAt: user.createdAt ?? null,
    updatedAt: user.updatedAt ?? null,
  };
}

export function createCustomerService({
  users = userRepository,
  bookings = bookingRepository,
} = {}) {
  return {
    getDashboard(customerId) {
      return bookings.dashboardForCustomer(customerId);
    },

    getDashboardOverview(customerId) {
      return bookings.dashboardForCustomer(customerId);
    },

    async getProfile(customerId) {
      const user = await users.findCustomerProfileById(customerId);
      if (!user) throw customerNotFound();
      return toCustomerProfile(user);
    },

    async updateProfile(customerId, changes) {
      const user = await users.updateCustomerProfile(customerId, changes);
      if (!user) throw customerNotFound();
      return toCustomerProfile(user);
    },

    async updateProfileImage(customerId, image) {
      const user = await users.updateCustomerProfile(customerId, { image });
      if (!user) throw customerNotFound();
      return toCustomerProfile(user);
    },
  };
}

export default createCustomerService();
