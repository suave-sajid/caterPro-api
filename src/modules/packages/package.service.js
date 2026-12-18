import AppError from '../../utils/AppError.js';
import config from '../../config/env.js';
import categoryRepository from '../categories/category.repository.js';
import packageRepository from './package.repository.js';

function normalizeName(name) {
  return name.normalize('NFKC').trim().toLocaleLowerCase('en');
}

function requireManager(actor) {
  if (!actor?.userId) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHENTICATED');
  }
  const roles = Array.isArray(actor.role) ? actor.role : [actor.role];
  if (!roles.includes(config.jwtManagerRole)) {
    throw new AppError('Only catering managers can manage packages.', 403, 'FORBIDDEN');
  }
}

function notFound() {
  return new AppError('Package not found.', 404, 'PACKAGE_NOT_FOUND');
}

export function createPackageService({
  packages = packageRepository,
  categories = categoryRepository,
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

  return {
    async create(input, actor) {
      requireManager(actor);
      await requireActiveCategory(input.categoryId);

      return packages.create({
        ...input,
        normalizedName: normalizeName(input.name),
        managerId: actor.userId,
      });
    },

    async listPublished(query) {
      const activeCategoryIds = await categories.findActiveIds();
      return packages.listPublished({ ...query, activeCategoryIds });
    },

    async getById(id, actor) {
      const actorRoles = Array.isArray(actor?.role) ? actor.role : [actor?.role];
      if (actorRoles.includes(config.jwtManagerRole) && actor.userId) {
        const ownedPackage = await packages.findOwnedById(id, actor.userId);
        if (ownedPackage) return ownedPackage;
      }

      const activeCategoryIds = await categories.findActiveIds();
      const cateringPackage = await packages.findPublishedById(id, activeCategoryIds);
      if (!cateringPackage) throw notFound();
      return cateringPackage;
    },

    async listMine(query, actor) {
      requireManager(actor);
      return packages.listByManager({
        ...query,
        managerId: actor.userId,
      });
    },

    async updateOwned(id, input, actor) {
      requireManager(actor);
      const current = await packages.findOwnedById(id, actor.userId);
      if (!current) throw notFound();
      if (current.status === 'archived') {
        throw new AppError('Archived packages cannot be updated.', 409, 'PACKAGE_ARCHIVED');
      }

      const changes = { ...input };
      if (changes.name) {
        changes.normalizedName = normalizeName(changes.name);
      }
      if (changes.categoryId) {
        await requireActiveCategory(changes.categoryId);
      } else if (changes.status === 'published') {
        await requireActiveCategory(String(current.categoryId));
      }

      const updated = await packages.updateOwned(id, actor.userId, changes);
      if (!updated) throw notFound();
      return updated;
    },

    async archiveOwned(id, actor) {
      requireManager(actor);
      const archived = await packages.archiveOwned(id, actor.userId);
      if (!archived) throw notFound();
      return archived;
    },

    async addMenuItem(id, input, actor) {
      requireManager(actor);
      const current = await packages.findOwnedById(id, actor.userId);
      if (!current || current.status === 'archived') throw notFound();
      if ((current.menuItems ?? []).length >= 100) {
        throw new AppError(
          'A package cannot contain more than 100 menu items.',
          409,
          'MENU_ITEM_LIMIT_REACHED',
        );
      }

      const updated = await packages.addMenuItem(id, actor.userId, input);
      if (!updated) throw notFound();
      return updated;
    },

    async updateMenuItem(id, menuItemId, input, actor) {
      requireManager(actor);
      const updated = await packages.updateMenuItem(
        id,
        actor.userId,
        menuItemId,
        input,
      );
      if (!updated) throw notFound();
      return updated;
    },

    async removeMenuItem(id, menuItemId, actor) {
      requireManager(actor);
      const updated = await packages.removeMenuItem(id, actor.userId, menuItemId);
      if (!updated) throw notFound();
      return updated;
    },
  };
}

export default createPackageService();
