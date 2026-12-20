import assert from 'node:assert/strict';
import test from 'node:test';
import Review from '../src/modules/reviews/review.model.js';
import { createReviewService } from '../src/modules/reviews/review.service.js';

const completedBooking = {
  _id: 'booking-1',
  customerId: 'customer-1',
  managerId: 'manager-1',
  packageId: 'package-1',
  bookingStatus: 'completed',
};

function createdReview(overrides = {}) {
  return {
    _id: 'review-1',
    bookingId: 'booking-1',
    customerId: 'customer-1',
    managerId: 'manager-1',
    customerName: 'Taylor',
    packageName: 'Celebration package',
    rating: 5,
    comment: 'Wonderful catering service.',
    isHidden: false,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

test('review model enforces one review per booking and indexed featured queries', () => {
  const indexes = Review.schema.indexes();
  assert.ok(indexes.some(([fields, options]) => (
    fields.bookingId === 1 && options.unique === true
  )));
  assert.ok(indexes.some(([fields]) => (
    fields.isHidden === 1 && fields.rating === -1 && fields.createdAt === -1
  )));
});

test('customer creates a review only for their own completed booking', async () => {
  const calls = [];
  const service = createReviewService({
    bookings: {
      async findForCustomer(bookingId, customerId) {
        calls.push(['booking', bookingId, customerId]);
        return completedBooking;
      },
    },
    reviews: {
      async findForBooking(bookingId, customerId) {
        calls.push(['existing', bookingId, customerId]);
        return null;
      },
      async create(data) {
        calls.push(['create', data]);
        return createdReview(data);
      },
    },
    users: {
      async findById(customerId) {
        assert.equal(customerId, 'customer-1');
        return { name: 'Taylor' };
      },
    },
    packages: {
      async findById(packageId) {
        assert.equal(packageId, 'package-1');
        return { name: 'Celebration package' };
      },
    },
  });

  const result = await service.create({
    bookingId: 'booking-1',
    rating: 5,
    comment: 'Wonderful catering service.',
  }, 'customer-1');

  assert.equal(result.customerName, 'Taylor');
  assert.equal(result.packageName, 'Celebration package');
  assert.equal(result.bookingId, 'booking-1');
  assert.equal(Object.hasOwn(result, 'customerId'), false);
  assert.deepEqual(calls.map(([name]) => name), [
    'booking',
    'existing',
    'create',
  ]);
  assert.equal(calls[2][1].customerId, 'customer-1');
  assert.equal(calls[2][1].managerId, 'manager-1');
});

test('review creation rejects another customer booking, incomplete bookings, and duplicates', async () => {
  const input = {
    bookingId: 'booking-1',
    rating: 4,
    comment: 'Good food.',
  };
  const ownerService = createReviewService({
    bookings: { async findForCustomer() { return null; } },
    reviews: { async findForBooking() { return null; } },
    users: {},
    packages: {},
  });
  await assert.rejects(
    ownerService.create(input, 'customer-2'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );

  const pendingService = createReviewService({
    bookings: {
      async findForCustomer() {
        return { ...completedBooking, bookingStatus: 'confirmed' };
      },
    },
    reviews: {},
    users: {},
    packages: {},
  });
  await assert.rejects(
    pendingService.create(input, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'BOOKING_NOT_COMPLETED',
  );

  const duplicateService = createReviewService({
    bookings: { async findForCustomer() { return completedBooking; } },
    reviews: { async findForBooking() { return createdReview(); } },
    users: {},
    packages: {},
  });
  await assert.rejects(
    duplicateService.create(input, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'REVIEW_ALREADY_EXISTS',
  );
});

test('unique-index duplicate races return a review conflict', async () => {
  const service = createReviewService({
    bookings: { async findForCustomer() { return completedBooking; } },
    reviews: {
      async findForBooking() { return null; },
      async create() {
        throw { code: 11000, keyPattern: { bookingId: 1 } };
      },
    },
    users: { async findById() { return { name: 'Taylor' }; } },
    packages: { async findById() { return { name: 'Celebration package' }; } },
  });

  await assert.rejects(
    service.create({
      bookingId: 'booking-1',
      rating: 5,
      comment: 'Wonderful catering service.',
    }, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'REVIEW_ALREADY_EXISTS',
  );
});

test('review reads, updates, and deletes remain owner-scoped', async () => {
  const review = createdReview();
  const calls = [];
  const service = createReviewService({
    reviews: {
      async findForCustomer(id, customerId) {
        calls.push(['get', id, customerId]);
        return id === 'review-1' && customerId === 'customer-1' ? review : null;
      },
      async findForBooking(bookingId, customerId) {
        calls.push(['bookingReview', bookingId, customerId]);
        return bookingId === 'booking-1' && customerId === 'customer-1' ? review : null;
      },
      async updateForCustomer(id, customerId, changes) {
        calls.push(['update', id, customerId, changes]);
        return id === 'review-1' && customerId === 'customer-1'
          ? { ...review, ...changes }
          : null;
      },
      async deleteForCustomer(id, customerId) {
        calls.push(['delete', id, customerId]);
        return id === 'review-1' && customerId === 'customer-1' ? review : null;
      },
    },
    bookings: {},
    users: {},
    packages: {},
  });

  assert.equal((await service.getMineById('review-1', 'customer-1')).id, 'review-1');
  assert.equal((await service.getForBooking('booking-1', 'customer-1')).id, 'review-1');
  assert.equal((await service.update('review-1', { rating: 4 }, 'customer-1')).rating, 4);
  assert.deepEqual(await service.delete('review-1', 'customer-1'), { id: 'review-1' });
  await assert.rejects(
    service.getMineById('review-1', 'customer-2'),
    (error) => error.statusCode === 404 && error.code === 'REVIEW_NOT_FOUND',
  );
  await assert.rejects(
    service.update('review-1', { rating: 2 }, 'customer-2'),
    (error) => error.statusCode === 404 && error.code === 'REVIEW_NOT_FOUND',
  );
  await assert.rejects(
    service.delete('review-1', 'customer-2'),
    (error) => error.statusCode === 404 && error.code === 'REVIEW_NOT_FOUND',
  );
  assert.ok(calls.some(([name, , customerId]) => name === 'get' && customerId === 'customer-2'));
});

test('featured testimonials exclude hidden or low-rated reviews and omit private fields', async () => {
  let limit;
  const service = createReviewService({
    reviews: {
      async listFeatured(value) {
        limit = value;
        return [createdReview({ customerId: 'private-customer-id' })];
      },
    },
    bookings: {},
    users: {},
    packages: {},
  });

  const testimonials = await service.listFeatured();
  assert.equal(limit, 8);
  assert.deepEqual(testimonials[0], {
    id: 'review-1',
    rating: 5,
    comment: 'Wonderful catering service.',
    customerName: 'Taylor',
    packageName: 'Celebration package',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
  });
  assert.equal(Object.hasOwn(testimonials[0], 'customerId'), false);
});

test('admin can list and hide reviews', async () => {
  const calls = [];
  const service = createReviewService({
    reviews: {
      async listForAdmin(query) {
        calls.push(['list', query]);
        return { items: [createdReview()], pagination: { totalCount: 1 } };
      },
      async hideForAdmin(id) {
        calls.push(['hide', id]);
        return id === 'review-1' ? createdReview({ isHidden: true }) : null;
      },
    },
    bookings: {},
    users: {},
    packages: {},
  });

  const result = await service.listForAdmin({ page: 1, limit: 20 });
  const hidden = await service.hideForAdmin('review-1');
  assert.equal(result.items[0].id, 'review-1');
  assert.equal(hidden.isHidden, true);
  assert.deepEqual(calls, [
    ['list', { page: 1, limit: 20 }],
    ['hide', 'review-1'],
  ]);
  await assert.rejects(
    service.hideForAdmin('missing'),
    (error) => error.statusCode === 404 && error.code === 'REVIEW_NOT_FOUND',
  );
});
