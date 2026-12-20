import assert from 'node:assert/strict';
import test from 'node:test';
import {
  categoryStatusSchema,
  createCategorySchema,
  updateCategorySchema,
} from '../src/modules/categories/category.validation.js';
import {
  adminPackageQuerySchema,
  createPackageSchema,
  managerPackageQuerySchema,
  publicPackageQuerySchema,
  updatePackageSchema,
} from '../src/modules/packages/package.validation.js';
import { transactionListQuerySchema } from '../src/modules/admin/admin.validation.js';
import {
  managerBookingQuerySchema,
  managerEventQuerySchema,
  updateEventProgressSchema,
} from '../src/modules/bookings/booking.validation.js';

const packageBody = {
  name: 'Garden Buffet',
  description: 'A balanced menu for celebrations and business events.',
  categoryId: '64b64c0f9f1f1f1f1f1f1111',
  pricePerPerson: 42.5,
  minimumGuestCount: 15,
};

test('category schemas validate fields and reject mass-assignment properties', () => {
  assert.equal(createCategorySchema.safeParse({ name: 'Desserts' }).success, true);
  assert.equal(createCategorySchema.safeParse({
    name: 'Desserts',
    isActive: false,
  }).success, false);
  assert.equal(categoryStatusSchema.safeParse({ isActive: false }).success, true);
});

test('category image fields accept HTTP URLs and reject other protocols', () => {
  assert.equal(createCategorySchema.safeParse({
    name: 'Wedding Catering',
    image: 'https://images.example.com/wedding.jpg',
  }).success, true);
  assert.equal(updateCategorySchema.safeParse({
    image: 'https://images.example.com/wedding.jpg',
  }).success, true);
  assert.equal(updateCategorySchema.safeParse({
    image: 'data:image/png;base64,abc',
  }).success, false);
});

test('package creation applies safe defaults and rejects manager IDs', () => {
  const result = createPackageSchema.safeParse(packageBody);
  assert.equal(result.success, true);
  assert.deepEqual(result.data.images, []);
  assert.deepEqual(result.data.menuItems, []);
  assert.equal(result.data.additionalInformation, '');
  assert.equal(result.data.status, 'draft');

  assert.equal(createPackageSchema.safeParse({
    ...packageBody,
    managerId: 'spoofed-manager',
  }).success, false);
});

test('package validation rejects invalid category, price, guests, and empty updates', () => {
  assert.equal(createPackageSchema.safeParse({
    ...packageBody,
    categoryId: 'not-an-object-id',
  }).success, false);
  assert.equal(createPackageSchema.safeParse({
    ...packageBody,
    pricePerPerson: 0,
  }).success, false);
  assert.equal(createPackageSchema.safeParse({
    ...packageBody,
    minimumGuestCount: 2.5,
  }).success, false);
  assert.equal(updatePackageSchema.safeParse({}).success, false);
});

test('package schema validates additional information and embedded menu item details', () => {
  const menuItem = {
    name: 'Roast vegetables',
    description: 'Seasonal vegetables roasted with herbs.',
    foodCategory: 'Side',
    image: 'https://images.example.com/roast-vegetables.jpg',
  };
  const result = createPackageSchema.safeParse({
    ...packageBody,
    additionalInformation: 'Please share dietary requirements before booking.',
    images: ['https://images.example.com/package.jpg'],
    menuItems: [menuItem],
  });

  assert.equal(result.success, true);
  assert.equal(result.data.additionalInformation, 'Please share dietary requirements before booking.');
  assert.deepEqual(result.data.menuItems, [menuItem]);
  assert.equal(createPackageSchema.safeParse({
    ...packageBody,
    menuItems: [{ ...menuItem, description: '' }],
  }).success, false);
  assert.equal(updatePackageSchema.safeParse({
    additionalInformation: 'x'.repeat(5001),
  }).success, false);
});

test('manager package filters accept pagination, search, and category', () => {
  const result = managerPackageQuerySchema.safeParse({
    page: '2',
    limit: '10',
    search: 'Buffet',
    categoryId: '64b64c0f9f1f1f1f1f1f1111',
    status: 'published',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.page, 2);
  assert.equal(result.data.categoryId, '64b64c0f9f1f1f1f1f1f1111');
  assert.equal(result.data.search, 'Buffet');
});

test('package list validation coerces pagination and checks price bounds', () => {
  const result = publicPackageQuerySchema.safeParse({
    page: '2',
    limit: '10',
    minPrice: '20',
    maxPrice: '50',
    sort: 'price_desc',
  });

  test('admin package filters accept category and supported package statuses', () => {
    const result = adminPackageQuerySchema.safeParse({
      page: '2',
      limit: '10',
      search: 'Buffet',
      categoryId: '64b64c0f9f1f1f1f1f1f1111',
      status: 'archived',
    });
    assert.equal(result.success, true);
    assert.equal(result.data.page, 2);
    assert.equal(result.data.status, 'archived');
    assert.equal(adminPackageQuerySchema.safeParse({ status: 'inactive' }).success, false);
  });
  assert.equal(result.success, true);
  assert.equal(result.data.page, 2);
  assert.equal(result.data.limit, 10);

  assert.equal(publicPackageQuerySchema.safeParse({
    minPrice: '100',
    maxPrice: '20',
  }).success, false);
  assert.equal(publicPackageQuerySchema.safeParse({ limit: '101' }).success, false);
});

test('admin transaction filters accept only persisted payment statuses and bounded search', () => {
  const result = transactionListQuerySchema.safeParse({
    page: '2',
    limit: '10',
    paymentStatus: 'paid',
    search: 'Taylor',
  });

  test('manager booking filters validate search, status, date range, and pagination', () => {
    const result = managerBookingQuerySchema.safeParse({
      page: '2',
      limit: '10',
      search: 'Taylor',
      bookingStatus: 'pending',
      eventDateFrom: '2027-01-01',
      eventDateTo: '2027-12-31',
    });
    assert.equal(result.success, true);
    assert.equal(result.data.page, 2);
    assert.equal(result.data.bookingStatus, 'pending');
    assert.equal(result.data.eventDateFrom.toISOString(), '2027-01-01T00:00:00.000Z');
    assert.equal(result.data.eventDateTo.toISOString(), '2027-12-31T23:59:59.999Z');
    assert.equal(managerBookingQuerySchema.safeParse({
      eventDateFrom: '2027-02-30',
    }).success, false);
    assert.equal(managerBookingQuerySchema.safeParse({
      bookingStatus: 'invalid',
    }).success, false);
    assert.equal(managerBookingQuerySchema.safeParse({
      managerId: 'another-manager',
    }).success, false);
    assert.equal(managerBookingQuerySchema.safeParse({
      eventDateFrom: '2027-12-31',
      eventDateTo: '2027-01-01',
    }).success, false);
  });
  assert.equal(result.success, true);
  assert.equal(result.data.page, 2);
  assert.equal(result.data.paymentStatus, 'paid');
  assert.equal(transactionListQuerySchema.safeParse({ paymentStatus: 'failed' }).success, false);
  assert.equal(transactionListQuerySchema.safeParse({ search: ' ' }).success, false);
});

test('manager event filters and progress updates validate supported values only', () => {
  const query = managerEventQuerySchema.safeParse({
    page: '3',
    limit: '10',
    search: 'Community Hall',
    eventStatus: 'in_progress',
    eventDateFrom: '2027-04-01',
    eventDateTo: '2027-04-30',
  });
  assert.equal(query.success, true);
  assert.equal(query.data.page, 3);
  assert.equal(query.data.eventStatus, 'in_progress');
  assert.equal(query.data.eventDateFrom.toISOString(), '2027-04-01T00:00:00.000Z');
  assert.equal(query.data.eventDateTo.toISOString(), '2027-04-30T23:59:59.999Z');
  assert.equal(managerEventQuerySchema.safeParse({
    eventStatus: 'pending',
  }).success, false);
  assert.equal(managerEventQuerySchema.safeParse({
    eventDateFrom: '2027-02-31',
  }).success, false);
  assert.equal(updateEventProgressSchema.safeParse({
    eventStatus: 'preparation',
  }).success, true);
  assert.equal(updateEventProgressSchema.safeParse({
    eventStatus: 'confirmed',
  }).success, false);
  assert.equal(updateEventProgressSchema.safeParse({
    eventStatus: 'completed',
    paymentStatus: 'paid',
  }).success, false);
});
