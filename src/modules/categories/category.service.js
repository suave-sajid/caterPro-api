import AppError from '../../utils/AppError.js';
import categoryRepository from './category.repository.js';
import packageRepository from '../packages/package.repository.js';

function normalizeName(name) {
  return name.normalize('NFKC').trim().toLocaleLowerCase('en');
}

export function createCategoryService({
  categories = categoryRepository,
  packages = packageRepository,
} = {}) {
  return {
    async create(input) {
      return categories.create({
        ...input,
        normalizedName: normalizeName(input.name),
      });
    },

    listActive() {
      return categories.findActive();
    },

    async listAll() {
      const allCategories = await categories.findAll();
      const counts = await packages.countByCategoryIds(
        allCategories.map((category) => category._id),
      );
      const countsByCategoryId = new Map(
        counts.map(({ _id, packageCount }) => [
          String(_id),
          packageCount,
        ]),
      );

      return allCategories.map((category) => ({
        ...category,
        packageCount: countsByCategoryId.get(String(category._id)) ?? 0,
      }));
    },

    async getActiveById(id) {
      const category = await categories.findActiveById(id);
      if (!category) {
        throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
      }
      return category;
    },

    async update(id, input) {
      const changes = { ...input };
      if (changes.name) {
        changes.normalizedName = normalizeName(changes.name);
      }

      const category = await categories.updateById(id, changes);
      if (!category) {
        throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
      }
      return category;
    },

    async setActive(id, isActive) {
      const category = await categories.setActive(id, isActive);
      if (!category) {
        throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
      }
      return category;
    },

    async delete(id) {
      const category = await categories.findById(id);
      if (!category) {
        throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
      }

      if (await packages.countByCategory(id)) {
        throw new AppError(
          'Category cannot be deleted while packages reference it.',
          409,
          'CATEGORY_IN_USE',
        );
      }

      await categories.deleteById(id);
    },
  };
}

export default createCategoryService();
