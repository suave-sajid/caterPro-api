import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import {
  buildAdminPackageListPipeline,
  buildCategoryPackageCountsPipeline,
} from '../src/modules/packages/package.repository.js';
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
    async findById(id) {
      calls.push(['findById', id]);
      return id === record._id ? { ...record } : null;
    },
    async listPublished(filters) {
      calls.push(['listPublished', filters]);
      return { items: [], pagination: { totalCount: 0, currentPage: 1, totalPages: 0, pageSize: 20 } };
    },
    async listAll(filters) {
      calls.push(['listAll', filters]);
      return { items: [record], pagination: { totalCount: 1, currentPage: 1, totalPages: 1, pageSize: 20 } };
    },
    async listAdmin(filters) {
      calls.push(['listAdmin', filters]);
      return { items: [record], pagination: { totalCount: 1, currentPage: 1, totalPages: 1, pageSize: 20 } };
    },
    async updateById(id, managerId, changes) {
      calls.push(['updateById', id, managerId, changes]);
      return id === record._id ? { ...record, ...changes } : null;
    },
    async adminUpdateById(id, changes) {
      calls.push(['adminUpdateById', id, changes]);
      return id === record._id ? { ...record, ...changes } : null;
    },
    async archiveById(id, managerId) {
      calls.push(['archiveById', id, managerId]);
      return id === record._id ? { ...record, status: 'archived' } : null;
    },
    async adminArchiveById(id) {
      calls.push(['adminArchiveById', id]);
      return id === record._id ? { ...record, status: 'archived' } : null;
    },
    async addMenuItem(id, managerId, item) {
      calls.push(['addMenuItem', id, managerId, item]);
      return id === record._id
        ? { ...record, menuItems: [...record.menuItems, item] }
        : null;
    },
    async updateMenuItem(id, managerId, menuItemId, changes) {
      calls.push(['updateMenuItem', id, managerId, menuItemId, changes]);
      return id === record._id
        ? { ...record, menuItems: [{ _id: menuItemId, ...changes }] }
        : null;
    },
    async removeMenuItem(id, managerId, menuItemId) {
      calls.push(['removeMenuItem', id, managerId, menuItemId]);
      return id === record._id ? { ...record, menuItems: [] } : null;
    },
  };
  const categories = {
    async findActiveById(id) {
      return id === categoryId ? { _id: categoryId, isActive: true } : null;
    },
    async findActiveIds() {
      return [categoryId];
    },
    async findById(id) {
      return id === categoryId
        ? { _id: categoryId, name: 'Buffet', image: null, isActive: true }
        : null;
    },
  };
  const users = {
    async findById(id) {
      return id === 'manager-1'
        ? {
          id,
          name: 'Manager One',
          email: 'manager@example.com',
          image: null,
          phoneNumber: 'must not be exposed',
        }
        : null;
    },
  };

  return {
    service: createPackageService({ packages, categories, users }),
    calls,
  };
}

test('package creation assigns the authenticated manager as owner', async () => {
  const { service, calls } = createHarness();
  const result = await service.create({
    name: '  Classic Buffet ',
    description: 'A complete buffet menu for events.',
    additionalInformation: 'Please share dietary requirements before booking.',
    categoryId,
    pricePerPerson: 35,
    minimumGuestCount: 10,
    menuItems: [{
      name: 'Roast vegetables',
      description: 'Seasonal vegetables roasted with herbs.',
      foodCategory: 'Side',
    }],
    managerId: 'attacker-controlled-id',
  }, 'manager-1');

  assert.equal(result.managerId, 'manager-1');
  assert.equal(result.normalizedName, 'classic buffet');
  const created = calls.find(([name]) => name === 'create')[1];
  assert.equal(created.managerId, 'manager-1');
  assert.equal(created.additionalInformation, 'Please share dietary requirements before booking.');
  assert.equal(created.menuItems[0].name, 'Roast vegetables');
});

test('package creation rejects missing or inactive categories', async () => {
  const { service } = createHarness();
  await assert.rejects(
    service.create({ categoryId: '64b64c0f9f1f1f1f1f1f3333' }),
    (error) => error.statusCode === 400 && error.code === 'INVALID_CATEGORY',
  );
});

test('package updates and archives are scoped to the owning manager', async () => {
  const { service, calls } = createHarness();
  const updated = await service.update(packageId, {
    name: 'Revised Buffet',
    additionalInformation: 'Updated service details.',
  }, 'manager-1');
  assert.equal(updated.normalizedName, 'revised buffet');
  assert.deepEqual(
    calls.find(([name]) => name === 'updateById').slice(1),
    [packageId, 'manager-1', {
      name: 'Revised Buffet',
      additionalInformation: 'Updated service details.',
      normalizedName: 'revised buffet',
    }],
  );

  const archived = await service.archive(packageId, 'manager-1');
  assert.equal(archived.status, 'archived');
  assert.deepEqual(calls.find(([name]) => name === 'archiveById').slice(1), [packageId, 'manager-1']);
});

test('a manager cannot update another manager package', async () => {
  const { service, calls } = createHarness();

  await assert.rejects(
    service.update(packageId, { name: 'Unauthorized change' }, 'manager-2'),
    (error) => error.statusCode === 404,
  );
  assert.equal(calls.some(([name]) => name === 'updateById'), false);
});

test('admin package updates preserve package ownership and archive instead of deleting', async () => {
  const { service, calls } = createHarness();
  const updated = await service.adminUpdate(packageId, {
    name: 'Admin Updated Buffet',
    pricePerPerson: 50,
  });
  assert.equal(updated.normalizedName, 'admin updated buffet');
  assert.deepEqual(calls.find(([name]) => name === 'adminUpdateById').slice(1), [
    packageId,
    {
      name: 'Admin Updated Buffet',
      pricePerPerson: 50,
      normalizedName: 'admin updated buffet',
    },
  ]);
  assert.equal(updated.managerId, 'manager-1');

  const archived = await service.adminArchive(packageId);
  assert.equal(archived.status, 'archived');
  assert.deepEqual(calls.find(([name]) => name === 'adminArchiveById').slice(1), [packageId]);
});

test('admin package list delegates filters and package details include category and safe manager data', async () => {
  const { service, calls } = createHarness();
  const filters = {
    page: 1,
    limit: 20,
    search: 'Classic',
    categoryId,
    status: 'published',
    sort: 'price_asc',
  };

  await service.listAll(filters);
  assert.deepEqual(calls.find(([name]) => name === 'listAdmin')[1], filters);

  const details = await service.getAdminById(packageId);
  assert.deepEqual(details.category, {
    id: categoryId,
    name: 'Buffet',
    image: null,
    isActive: true,
  });
  assert.deepEqual(details.manager, {
    id: 'manager-1',
    name: 'Manager One',
    email: 'manager@example.com',
    image: null,
  });
  assert.equal(details.phoneNumber, undefined);
  assert.equal(details.manager.phoneNumber, undefined);
  assert.equal(details.id, packageId);
  await assert.rejects(
    service.getAdminById('missing-package'),
    (error) => error.statusCode === 404 && error.code === 'PACKAGE_NOT_FOUND',
  );
});

test('admin package list pipeline filters, paginates, and limits joined manager fields', () => {
  const filters = {
    page: 2,
    limit: 5,
    search: ' Classic ',
    categoryId,
    status: 'published',
    sort: 'price_desc',
  };
  const pipeline = buildAdminPackageListPipeline(filters, {
    categoryCollectionName: 'categories',
    userCollectionName: 'user',
  });

  test('category package counts aggregate only requested category IDs', () => {
    const categoryIds = [
      new mongoose.Types.ObjectId(categoryId),
      new mongoose.Types.ObjectId('64b64c0f9f1f1f1f1f1f3333'),
    ];
    assert.deepEqual(buildCategoryPackageCountsPipeline(categoryIds), [
      { $match: { categoryId: { $in: categoryIds } } },
      {
        $group: {
          _id: '$categoryId',
          packageCount: { $sum: 1 },
        },
      },
    ]);
  });

  assert.equal(
    pipeline[0].$match.categoryId.toString(),
    new mongoose.Types.ObjectId(categoryId).toString(),
  );
  assert.equal(pipeline[0].$match.status, 'published');
  assert.equal(pipeline[0].$match.normalizedName.source, '^classic');
  assert.deepEqual(pipeline[1].$sort, { pricePerPerson: -1, _id: 1 });
  assert.deepEqual(pipeline.slice(2, 4), [{ $skip: 5 }, { $limit: 5 }]);
  const managerLookup = pipeline.find((stage) => stage.$lookup?.from === 'user');
  assert.ok(managerLookup);
  assert.deepEqual(managerLookup.$lookup.pipeline[1], {
    $project: { _id: 1, id: 1, name: 1, email: 1, image: 1 },
  });
  assert.equal(pipeline.at(-1).$project.id.$toString, '$_id');
});

test('public package lookup hides drafts and manager listings are owner-scoped', async () => {
  const { service, calls } = createHarness();
  await assert.rejects(
    service.getById(packageId),
    (error) => error.statusCode === 404,
  );

  await service.listMine({ page: 2, limit: 5 }, 'manager-1');
  const query = calls.find(([name]) => name === 'listAll')[1];
  assert.deepEqual(query, { page: 2, limit: 5, managerId: 'manager-1' });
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

test('manager can manage embedded menu items for their own packages', async () => {
  const { service, calls } = createHarness();
  const item = { name: 'Roast vegetables', foodCategory: 'Side' };

  await service.addMenuItem(packageId, item, 'manager-1');
  await service.updateMenuItem(packageId, 'item-1', { name: 'Roasted vegetables' }, 'manager-1');
  await service.removeMenuItem(packageId, 'item-1', 'manager-1');

  assert.deepEqual(calls.filter(([name]) => name.endsWith('MenuItem')).map(([name]) => name), [
    'addMenuItem',
    'updateMenuItem',
    'removeMenuItem',
  ]);
});
