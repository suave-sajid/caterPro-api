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
  publicPackageQuerySchema,
  updatePackageSchema,
} from '../src/modules/packages/package.validation.js';
import { transactionListQuerySchema } from '../src/modules/admin/admin.validation.js';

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
  assert.equal(result.success, true);
  assert.equal(result.data.page, 2);
  assert.equal(result.data.paymentStatus, 'paid');
  assert.equal(transactionListQuerySchema.safeParse({ paymentStatus: 'failed' }).success, false);
  assert.equal(transactionListQuerySchema.safeParse({ search: ' ' }).success, false);
});
