import AppError from '../../utils/AppError.js';
import bookingRepository from '../bookings/booking.repository.js';
import packageRepository from '../packages/package.repository.js';
import userRepository from '../users/user.repository.js';
import reviewRepository from './review.repository.js';

const FEATURED_REVIEW_LIMIT = 8;

function requireCustomerId(customerId) {
  if (typeof customerId !== 'string' || customerId.length === 0) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHENTICATED');
  }
}

function notFound() {
  return new AppError('Review not found.', 404, 'REVIEW_NOT_FOUND');
}

function toReview(review) {
  return {
    id: String(review.id ?? review._id),
    bookingId: String(review.bookingId),
    rating: review.rating,
    comment: review.comment,
    customerName: review.customerName || 'CaterPro customer',
    packageName: review.packageName || 'Catering booking',
    isHidden: review.isHidden === true,
    createdAt: review.createdAt ?? null,
    updatedAt: review.updatedAt ?? null,
  };
}

function toFeaturedReview(review) {
  const { id, rating, comment, customerName, packageName, createdAt } = toReview(review);
  return { id, rating, comment, customerName, packageName, createdAt };
}

function isDuplicateBookingReview(error) {
  return error?.code === 11000
    && (error.keyPattern?.bookingId || error.keyValue?.bookingId);
}

export function createReviewService({
  reviews = reviewRepository,
  bookings = bookingRepository,
  packages = packageRepository,
  users = userRepository,
} = {}) {
  return {
    async listMine(query, customerId) {
      requireCustomerId(customerId);
      const result = await reviews.listForCustomer(customerId, query);
      return {
        ...result,
        items: result.items.map(toReview),
      };
    },

    async getMineById(id, customerId) {
      requireCustomerId(customerId);
      const review = await reviews.findForCustomer(id, customerId);
      if (!review) throw notFound();
      return toReview(review);
    },

    async getForBooking(bookingId, customerId) {
      requireCustomerId(customerId);
      const review = await reviews.findForBooking(bookingId, customerId);
      return review ? toReview(review) : null;
    },

    async create(input, customerId) {
      requireCustomerId(customerId);
      const booking = await bookings.findForCustomer(input.bookingId, customerId);
      if (!booking) {
        throw new AppError('Booking not found.', 404, 'BOOKING_NOT_FOUND');
      }
      if (booking.bookingStatus !== 'completed') {
        throw new AppError(
          'A review can be submitted only for a completed booking.',
          409,
          'BOOKING_NOT_COMPLETED',
        );
      }
      if (await reviews.findForBooking(input.bookingId, customerId)) {
        throw new AppError(
          'This booking already has a review.',
          409,
          'REVIEW_ALREADY_EXISTS',
        );
      }

      const [customer, cateringPackage] = await Promise.all([
        users.findById(customerId),
        packages.findById(String(booking.packageId)),
      ]);
      try {
        const review = await reviews.create({
          bookingId: booking._id ?? input.bookingId,
          customerId,
          managerId: booking.managerId,
          customerName: customer?.name || 'CaterPro customer',
          packageName: cateringPackage?.name || 'Catering booking',
          rating: input.rating,
          comment: input.comment,
        });
        return toReview(review);
      } catch (error) {
        if (isDuplicateBookingReview(error)) {
          throw new AppError(
            'This booking already has a review.',
            409,
            'REVIEW_ALREADY_EXISTS',
          );
        }
        throw error;
      }
    },

    async update(id, changes, customerId) {
      requireCustomerId(customerId);
      const review = await reviews.updateForCustomer(id, customerId, changes);
      if (!review) throw notFound();
      return toReview(review);
    },

    async delete(id, customerId) {
      requireCustomerId(customerId);
      const review = await reviews.deleteForCustomer(id, customerId);
      if (!review) throw notFound();
      return { id: String(review.id ?? review._id) };
    },

    async listFeatured() {
      const reviewsList = await reviews.listFeatured(FEATURED_REVIEW_LIMIT);
      return reviewsList.map(toFeaturedReview);
    },

    async listForAdmin(query) {
      const result = await reviews.listForAdmin(query);
      return {
        ...result,
        items: result.items.map(toReview),
      };
    },

    async hideForAdmin(id) {
      const review = await reviews.hideForAdmin(id);
      if (!review) throw notFound();
      return toReview(review);
    },
  };
}

export default createReviewService();
