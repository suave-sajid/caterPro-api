import assert from 'node:assert/strict';
import test from 'node:test';
import { createPackageService } from '../src/modules/packages/package.service.js';

const categoryId = '64b64c0f9f1f1f1f1f1f1111';
const packageId = '64b64c0f9f1f1f1f1f1f2222';

function createHarness() {
  const calls = [];
  const record = {
    _id: packageId,
    name: 'Classic Buffet',
    normalizedName: 'classic buffet',
    description: 'A complete buffet menu for events.',
    categoryId,
    pricePerPerson: 35,
    minimumGuestCount: 10,
    images: [],
    menuItems: [],
    managerId: 'manager-1',
    status: 'draft',
  };
  const packages = {
    async create(data) {
      calls.push(['create', data]);
      return data;
    },
    async countByCategory() {
      return 0;
    },
    async findOwnedById(id, managerId) {
      calls.push(['findOwnedById', id, managerId]);
      return id === record._id && managerId === record.managerId ? { ...record } : null;
    },
    async findPublishedById(id, activeCategoryIds) {
      calls.push(['findPublishedById', id, activeCategoryIds]);
      return id === record._id && activeCategoryIds.includes(categoryId)
        ? { ...record, status: 'published' }
        : null;
    },
    async listPublished(filters) {
      calls.push(['listPublished', filters]);
      return { items: [], pagination: { totalCount: 0, currentPage: 1, totalPages: 0, pageSize: 20 } };
    },
    async listByManager(filters) {
      calls.push(['listByManager', filters]);
      return { items: [record], pagination: { totalCount: 1, currentPage: 1, totalPages: 1, pageSize: 20 } };
    },
    async updateOwned(id, managerId, changes) {
      calls.push(['updateOwned', id, managerId, changes]);
      return id === record._id && managerId === record.managerId
        ? { ...record, ...changes }
        : null;
    },
    async archiveOwned(id, managerId) {
      calls.push(['archiveOwned', id, managerId]);
      return id === record._id && managerId === record.managerId
        ? { ...record, status: 'archived' }
        : null;
    },
    async addMenuItem(id, managerId, item) {
      calls.push(['addMenuItem', id, managerId, item]);
      return id === record._id && managerId === record.managerId
        ? { ...record, menuItems: [...record.menuItems, item] }
        : null;
    },
    async updateMenuItem(id, managerId, menuItemId, changes) {
      calls.push(['updateMenuItem', id, managerId, menuItemId, changes]);
      return id === record._id && managerId === record.managerId
        ? { ...record, menuItems: [{ _id: menuItemId, ...changes }] }
        : null;
    },
    async removeMenuItem(id, managerId, menuItemId) {
      calls.push(['removeMenuItem', id, managerId, menuItemId]);
      return id === record._id && managerId === record.managerId
        ? { ...record, menuItems: [] }
        : null;
    },
  };
  const categories = {
    async findActiveById(id) {
      return id === categoryId ? { _id: categoryId, isActive: true } : null;
    },
    async findActiveIds() {
      return [categoryId];
    },
  };

  return {
    service: createPackageService({ packages, categories }),
    calls,
    packages,
    categories,
  };
}

const manager = { userId: 'manager-1', role: 'catering_manager' };

test('package creation derives manager ownership from authenticated actor', async () => {
  const { service, calls } = createHarness();
  const result = await service.create({
    name: '  Classic Buffet ',
    description: 'A complete buffet menu for events.',
    categoryId,
    pricePerPerson: 35,
    minimumGuestCount: 10,
    managerId: 'attacker-controlled-id',
  }, manager);

  assert.equal(result.managerId, manager.userId);
  assert.equal(result.normalizedName, 'classic buffet');
  assert.equal(calls.find(([name]) => name === 'create')[1].managerId, manager.userId);
});

test('customers cannot create packages', async () => {
  const { service } = createHarness();
  await assert.rejects(
    service.create({ categoryId }, { userId: 'customer-1', role: 'customer' }),
    (error) => error.statusCode === 403,
  );
});

test('package creation rejects missing or inactive categories', async () => {
  const { service } = createHarness();
  await assert.rejects(
    service.create({ categoryId: '64b64c0f9f1f1f1f1f1f3333' }, manager),
    (error) => error.statusCode === 400 && error.code === 'INVALID_CATEGORY',
  );
});

test('package updates and archives are scoped to the authenticated manager', async () => {
  const { service, calls } = createHarness();
  const updated = await service.updateOwned(packageId, { name: 'Revised Buffet' }, manager);
  assert.equal(updated.normalizedName, 'revised buffet');
  assert.deepEqual(
    calls.find(([name]) => name === 'updateOwned').slice(1, 3),
    [packageId, manager.userId],
  );

  const archived = await service.archiveOwned(packageId, manager);
  assert.equal(archived.status, 'archived');
  assert.deepEqual(
    calls.find(([name]) => name === 'archiveOwned').slice(1),
    [packageId, manager.userId],
  );
});

test('a different manager cannot update or archive another manager package', async () => {
  const { service } = createHarness();
  const otherManager = { userId: 'manager-2', role: 'catering_manager' };

  await assert.rejects(
    service.updateOwned(packageId, { name: 'Stolen' }, otherManager),
    (error) => error.statusCode === 404,
  );
  await assert.rejects(
    service.archiveOwned(packageId, otherManager),
    (error) => error.statusCode === 404,
  );
});

test('public package queries are restricted to active categories', async () => {
  const { service, calls } = createHarness();
  await service.listPublished({
    page: 2,
    limit: 5,
    search: 'Classic',
    categoryId,
    minPrice: 20,
    maxPrice: 50,
    sort: 'price_desc',
  });

  const query = calls.find(([name]) => name === 'listPublished')[1];
  assert.deepEqual(query.activeCategoryIds, [categoryId]);
  assert.equal(query.managerId, undefined);
  assert.equal(query.page, 2);
  assert.equal(query.sort, 'price_desc');
});

test('package details expose drafts to their owner only', async () => {
  const { service } = createHarness();
  const own = await service.getById(packageId, manager);
  assert.equal(own.status, 'draft');

  const publicPackage = await service.getById(packageId, undefined);
  assert.equal(publicPackage.status, 'published');
});

test('embedded menu items are changed only through owner-scoped repository operations', async () => {
  const { service, calls } = createHarness();
  const item = { name: 'Roast vegetables', foodCategory: 'Side' };

  await service.addMenuItem(packageId, item, manager);
  await service.updateMenuItem(packageId, 'item-1', { name: 'Roasted vegetables' }, manager);
  await service.removeMenuItem(packageId, 'item-1', manager);

  for (const [operation, ...args] of calls.filter(([name]) => name.endsWith('MenuItem'))) {
    assert.equal(args[1], manager.userId, `${operation} uses the authenticated manager ID`);
  }
});
