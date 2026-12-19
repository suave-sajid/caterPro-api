import AppError from '../../utils/AppError.js';
import categoryRepository from '../categories/category.repository.js';
import userRepository from '../users/user.repository.js';
import packageRepository from './package.repository.js';

function normalizeName(name) {
  return name.normalize('NFKC').trim().toLocaleLowerCase('en');
}

function notFound() {
  return new AppError('Package not found.', 404, 'PACKAGE_NOT_FOUND');
}

export function createPackageService({
  packages = packageRepository,
  categories = categoryRepository,
  users = userRepository,
} = {}) {
  async function requireActiveCategory(categoryId) {
    const category = await categories.findActiveById(categoryId);
    if (!category) {
      throw new AppError(
        'The selected category does not exist or is inactive.',
        400,
        'INVALID_CATEGORY',
      );
    }
  }

  async function prepareUpdate(current, input) {
    const changes = { ...input };
    if (changes.name) {
      changes.normalizedName = normalizeName(changes.name);
    }
    if (changes.categoryId) {
      await requireActiveCategory(changes.categoryId);
    } else if (changes.status === 'published') {
      await requireActiveCategory(String(current.categoryId));
    }
    return changes;
  }

  return {
    async create(input, managerId) {
      await requireActiveCategory(input.categoryId);

      return packages.create({
        ...input,
        normalizedName: normalizeName(input.name),
        managerId,
      });
    },

    async listPublished(query) {
      const activeCategoryIds = await categories.findActiveIds();
      return packages.listPublished({ ...query, activeCategoryIds });
    },

    async getById(id) {
      const cateringPackage = await packages.findById(id);
      if (!cateringPackage || cateringPackage.status !== 'published') throw notFound();
      return cateringPackage;
    },

    listMine(query, managerId) {
      return packages.listAll({ ...query, managerId });
    },

    listAll(query) {
      return packages.listAdmin(query);
    },

    async getAdminById(id) {
      const cateringPackage = await packages.findById(id);
      if (!cateringPackage) throw notFound();

      const [category, manager] = await Promise.all([
        categories.findById(cateringPackage.categoryId),
        users.findById(cateringPackage.managerId),
      ]);

      return {
        id: String(cateringPackage._id ?? cateringPackage.id),
        name: cateringPackage.name,
        description: cateringPackage.description,
        categoryId: String(cateringPackage.categoryId),
        category: category
          ? {
            id: String(category._id ?? category.id),
            name: category.name,
            image: category.image ?? null,
            isActive: category.isActive === true,
          }
          : null,
        pricePerPerson: cateringPackage.pricePerPerson,
        minimumGuestCount: cateringPackage.minimumGuestCount,
        images: cateringPackage.images ?? [],
        menuItems: cateringPackage.menuItems ?? [],
        managerId: String(cateringPackage.managerId),
        manager: manager
          ? {
            id: String(manager.id ?? manager._id),
            name: typeof manager.name === 'string' ? manager.name : null,
            email: typeof manager.email === 'string' ? manager.email : null,
            image: typeof manager.image === 'string' ? manager.image : null,
          }
          : null,
        status: cateringPackage.status,
        createdAt: cateringPackage.createdAt ?? null,
        updatedAt: cateringPackage.updatedAt ?? null,
      };
    },

    async update(id, input, managerId) {
      const current = await packages.findById(id);
      if (!current || current.managerId !== managerId) throw notFound();
      if (current.status === 'archived') {
        throw new AppError('Archived packages cannot be updated.', 409, 'PACKAGE_ARCHIVED');
      }

      const changes = await prepareUpdate(current, input);
      const updated = await packages.updateById(id, managerId, changes);
      if (!updated) throw notFound();
      return updated;
    },

    async adminUpdate(id, input) {
      const current = await packages.findById(id);
      if (!current) throw notFound();
      if (current.status === 'archived') {
        throw new AppError('Archived packages cannot be updated.', 409, 'PACKAGE_ARCHIVED');
      }

      const changes = await prepareUpdate(current, input);
      const updated = await packages.adminUpdateById(id, changes);
      if (!updated) throw notFound();
      return updated;
    },

    async adminArchive(id) {
      const current = await packages.findById(id);
      if (!current) throw notFound();
      if (current.status === 'archived') return current;

      const archived = await packages.adminArchiveById(id);
      if (!archived) throw notFound();
      return archived;
    },

    async archive(id, managerId) {
      const archived = await packages.archiveById(id, managerId);
      if (!archived) throw notFound();
      return archived;
    },

    async addMenuItem(id, input, managerId) {
      const current = await packages.findById(id);
      if (
        !current
        || current.managerId !== managerId
        || current.status === 'archived'
      ) throw notFound();
      if ((current.menuItems ?? []).length >= 100) {
        throw new AppError(
          'A package cannot contain more than 100 menu items.',
          409,
          'MENU_ITEM_LIMIT_REACHED',
        );
      }

      const updated = await packages.addMenuItem(id, managerId, input);
      if (!updated) throw notFound();
      return updated;
    },

    async updateMenuItem(id, menuItemId, input, managerId) {
      const updated = await packages.updateMenuItem(
        id,
        managerId,
        menuItemId,
        input,
      );
      if (!updated) throw notFound();
      return updated;
    },

    async removeMenuItem(id, menuItemId, managerId) {
      const updated = await packages.removeMenuItem(id, managerId, menuItemId);
      if (!updated) throw notFound();
      return updated;
    },
  };
}

export default createPackageService();
