import assert from 'node:assert/strict';
import test from 'node:test';
import Category from '../src/modules/categories/category.model.js';
import CateringPackage from '../src/modules/packages/package.model.js';
import {
  buildPagination,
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
  assert.ok(packageIndexes.some(([keys]) => keys.managerId === 1 && keys.createdAt === -1));
  assert.ok(packageIndexes.some(([keys]) => (
    keys.status === 1 && keys.categoryId === 1 && keys.pricePerPerson === 1
  )));
  assert.ok(packageIndexes.some(([keys]) => keys.normalizedName === 1));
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
