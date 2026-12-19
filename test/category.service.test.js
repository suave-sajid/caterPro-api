import assert from 'node:assert/strict';
import test from 'node:test';
import { createCategoryService } from '../src/modules/categories/category.service.js';

function createHarness() {
  const rows = new Map();
  let nextId = 1;
  const categories = {
    async create(data) {
      const record = { _id: String(nextId++), ...data, isActive: true };
      rows.set(record._id, record);
      return record;
    },
    async findActive() {
      return [...rows.values()]
        .filter((record) => record.isActive)
        .sort((left, right) => left.name.localeCompare(right.name));
    },
    async findAll() {
      return [...rows.values()].sort((left, right) => left.name.localeCompare(right.name));
    },
    async findActiveById(id) {
      const record = rows.get(id);
      return record?.isActive ? record : null;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async updateById(id, changes) {
      const record = rows.get(id);
      if (!record) return null;
      Object.assign(record, changes);
      return record;
    },
    async setActive(id, isActive) {
      const record = rows.get(id);
      if (!record) return null;
      record.isActive = isActive;
      return record;
    },
    async deleteById(id) {
      const record = rows.get(id);
      rows.delete(id);
      return record;
    },
  };
  const packages = {
    references: 0,
    async countByCategory() {
      return this.references;
    },
    async countByCategoryIds(ids) {
      return ids.map((id) => ({
        _id: id,
        packageCount: this.references,
      }));
    },
  };

  return {
    service: createCategoryService({ categories, packages }),
    categories,
    packages,
    rows,
  };
}

test('category create, read, update, activate, deactivate, and delete', async () => {
  const { service, rows } = createHarness();
  const created = await service.create({ name: '  Buffet  ', description: 'Dinner service' });

  assert.equal(created.normalizedName, 'buffet');
  assert.equal((await service.getActiveById(created._id)).name, '  Buffet  ');

  const updated = await service.update(created._id, { name: 'Garden Buffet' });
  assert.equal(updated.normalizedName, 'garden buffet');

  await service.setActive(created._id, false);
  assert.deepEqual(await service.listActive(), []);
  assert.deepEqual((await service.listAll()).map((category) => category.packageCount), [0]);
  await assert.rejects(
    service.getActiveById(created._id),
    (error) => error.statusCode === 404,
  );

  await service.setActive(created._id, true);
  assert.equal((await service.listActive()).length, 1);
  await service.delete(created._id);
  assert.equal(rows.size, 0);
});

test('category cannot be deleted while packages reference it', async () => {
  const { service, packages, rows } = createHarness();
  const category = await service.create({ name: 'Dessert' });
  packages.references = 1;

  await assert.rejects(
    service.delete(category._id),
    (error) => error.statusCode === 409 && error.code === 'CATEGORY_IN_USE',
  );
  assert.equal(rows.has(category._id), true);
});

test('category lookups return not found for missing IDs', async () => {
  const { service } = createHarness();
  await assert.rejects(
    service.update('missing', { name: 'Other' }),
    (error) => error.statusCode === 404,
  );
  await assert.rejects(
    service.delete('missing'),
    (error) => error.statusCode === 404,
  );
});
