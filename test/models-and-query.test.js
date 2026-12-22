import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import test from 'node:test';
import Category from '../src/modules/categories/category.model.js';
import Booking from '../src/modules/bookings/booking.model.js';
import Payment from '../src/modules/payments/payment.model.js';
import { buildAdminFilter } from '../src/modules/bookings/booking.repository.js';
import CateringPackage from '../src/modules/packages/package.model.js';
import {
  buildPagination,
  buildAssistantPackageFilter,
  buildPackageFilter,
  buildPackageSort,
} from '../src/modules/packages/package.repository.js';

test('category and package models declare query and uniqueness indexes', () => {
  const categoryIndexes = Category.schema.indexes();
  const packageIndexes = CateringPackage.schema.indexes();

  assert.ok(categoryIndexes.some(([keys, options]) => (
    keys.normalizedName === 1 && options.unique === true
  )));
  assert.ok(categoryIndexes.some(([keys]) => keys.isActive === 1 && keys.name === 1));
  assert.ok(packageIndexes.some(([keys]) => (
    keys.status === 1 && keys.categoryId === 1 && keys.pricePerPerson === 1
  )));
  assert.ok(packageIndexes.some(([keys]) => keys.normalizedName === 1));
  assert.equal(CateringPackage.schema.path('additionalInformation').instance, 'String');
  assert.equal(CateringPackage.schema.path('additionalInformation').defaultValue, '');
  assert.equal(CateringPackage.schema.path('menuItems').schema.path('description').isRequired, true);
});

test('booking model requires ownership, event details, prices, and status timestamps', () => {
  const schema = Booking.schema;

  assert.equal(schema.path('customerId').isRequired, true);
  assert.equal(schema.path('managerId').isRequired, true);
  assert.equal(schema.path('packageId').options.ref, 'CateringPackage');
  assert.equal(schema.path('eventDate').instance, 'Date');
  assert.equal(schema.path('guestCount').options.validate(15), true);
  assert.deepEqual(schema.path('bookingStatus').enumValues, [
    'pending',
    'confirmed',
    'rejected',
    'completed',
    'cancelled',
  ]);
  assert.deepEqual(schema.path('eventStatus').enumValues, [
    'confirmed',
    'preparation',
    'in_progress',
    'completed',
  ]);
  assert.deepEqual(schema.path('paymentStatus').enumValues, ['not_due', 'due', 'paid']);
  assert.equal(schema.options.timestamps, true);
  assert.ok(schema.indexes().some(([keys]) => (
    keys.customerId === 1 && keys.eventDate === 1
  )));
});

test('payment model validates paisa amounts and declares payment indexes', async () => {
  const payment = new Payment({
    bookingId: new mongoose.Types.ObjectId(),
    customerId: 'customer-1',
    managerId: 'manager-1',
    amount: 12500,
  });

  assert.equal(payment.currency, 'bdt');
  assert.equal(payment.status, 'pending');
  assert.equal(payment.stripeSessionId, undefined);
  assert.equal(payment.stripePaymentIntentId, undefined);
  assert.equal(payment.paymentMethod, undefined);
  assert.equal(Payment.schema.path('paymentMethod').options.maxlength, 50);
  assert.deepEqual(Payment.schema.path('status').enumValues, [
    'pending',
    'paid',
    'failed',
    'cancelled',
    'refunded',
  ]);
  assert.deepEqual(Payment.schema.path('refundReason').enumValues, [
    'requested_by_customer',
    'duplicate',
    'fraudulent',
  ]);
  assert.deepEqual(Payment.schema.path('refundStatus').enumValues, [
    'pending',
    'succeeded',
    'failed',
  ]);
  assert.equal(Payment.schema.path('refundStatus').defaultValue, undefined);
  assert.equal(Payment.schema.path('bookingId').options.ref, 'Booking');
  assert.equal(Payment.schema.options.timestamps, true);

  const indexes = Payment.schema.indexes();
  assert.ok(indexes.some(([keys, options]) => (
    keys.bookingId === 1
    && options.unique === true
    && options.partialFilterExpression.status === 'paid'
  )));
  assert.ok(indexes.some(([keys, options]) => (
    keys.refundRequestId === 1
    && options.unique === true
    && options.partialFilterExpression.refundRequestId.$type === 'string'
  )));
  assert.ok(indexes.some(([keys, options]) => (
    keys.stripeRefundId === 1
    && options.unique === true
    && options.partialFilterExpression.stripeRefundId.$type === 'string'
  )));
  assert.ok(indexes.some(([keys, options]) => (
    keys.bookingId === 1
    && options.unique === true
    && options.partialFilterExpression.status === 'pending'
  )));

  await assert.rejects(new Payment({
    bookingId: new mongoose.Types.ObjectId(),
    customerId: 'customer-1',
    managerId: 'manager-1',
    amount: 125.5,
  }).validate(), /Amount must be an integer number of paisa/);
  await assert.rejects(new Payment({
    bookingId: new mongoose.Types.ObjectId(),
    customerId: 'customer-1',
    managerId: 'manager-1',
    amount: 12500,
    refundAmount: 1.5,
  }).validate(), /Refund amount must be an integer number of paisa/);
});

test('admin booking filter combines manager, date, status, and customer-name matches', () => {
  const eventDateFrom = new Date('2027-01-01T00:00:00.000Z');
  const eventDateTo = new Date('2027-12-31T23:59:59.999Z');
  assert.deepEqual(buildAdminFilter({
    managerId: 'manager-1',
    eventDateFrom,
    eventDateTo,
    bookingStatus: 'completed',
    paymentStatus: 'due',
  }, ['customer-1']), {
    managerId: 'manager-1',
    eventDate: { $gte: eventDateFrom, $lte: eventDateTo },
    bookingStatus: 'completed',
    paymentStatus: 'due',
    customerId: { $in: ['customer-1'] },
  });
});

test('public package query combines active category, price, and escaped prefix search', () => {
  const categoryId = '64b64c0f9f1f1f1f1f1f1111';
  const filter = buildPackageFilter({
    status: 'published',
    categoryId,
    categoryIds: [categoryId],
    search: 'A.*',
    minPrice: 10,
    maxPrice: 75,
  });

  assert.equal(filter.status, 'published');
  assert.deepEqual(filter.categoryId.$in, [categoryId]);
  assert.equal(filter.pricePerPerson.$gte, 10);
  assert.equal(filter.pricePerPerson.$lte, 75);
  assert.equal(filter.normalizedName.test('a.* special'), true);
  assert.equal(filter.normalizedName.test('anything a.*'), false);
});

test('assistant package query only includes active published packages matching guest and total budget limits', () => {
  assert.deepEqual(buildAssistantPackageFilter({
    activeCategoryIds: ['category-1', 'category-2'],
    guestCount: 80,
    budget: 40000,
  }), {
    status: 'published',
    categoryId: { $in: ['category-1', 'category-2'] },
    minimumGuestCount: { $lte: 80 },
    pricePerPerson: { $lte: 500 },
  });
  assert.deepEqual(buildAssistantPackageFilter({
    activeCategoryIds: ['category-1'],
  }), {
    status: 'published',
    categoryId: { $in: ['category-1'] },
  });
});

test('package sort is constrained to supported server-side orders', () => {
  assert.deepEqual(buildPackageSort('price_asc'), { pricePerPerson: 1, _id: 1 });
  assert.deepEqual(buildPackageSort('price_desc'), { pricePerPerson: -1, _id: 1 });
  assert.deepEqual(buildPackageSort('newest'), { createdAt: -1, _id: -1 });
});

test('pagination metadata reports count, requested page, and total pages', () => {
  assert.deepEqual(buildPagination(34, 2, 10), {
    totalCount: 34,
    currentPage: 2,
    totalPages: 4,
    pageSize: 10,
  });
  assert.equal(buildPagination(0, 1, 20).totalPages, 0);
});
