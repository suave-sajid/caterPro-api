import CateringPackage from './package.model.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildPackageFilter({
  managerId,
  status,
  categoryId,
  categoryIds,
  search,
  minPrice,
  maxPrice,
}) {
  const filter = {};

  if (managerId) filter.managerId = managerId;
  if (status) filter.status = status;

  if (categoryIds) {
    const activeMatches = categoryId
      ? categoryIds.filter((id) => String(id) === String(categoryId))
      : categoryIds;
    filter.categoryId = { $in: activeMatches };
  } else if (categoryId) {
    filter.categoryId = categoryId;
  }

  if (search) {
    const prefix = new RegExp(`^${escapeRegex(search.normalize('NFKC').trim().toLocaleLowerCase('en'))}`);
    filter.normalizedName = prefix;
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.pricePerPerson = {};
    if (minPrice !== undefined) filter.pricePerPerson.$gte = minPrice;
    if (maxPrice !== undefined) filter.pricePerPerson.$lte = maxPrice;
  }

  return filter;
}

export function buildPackageSort(sort) {
  if (sort === 'price_desc') {
    return { pricePerPerson: -1, _id: 1 };
  }
  if (sort === 'price_asc') {
    return { pricePerPerson: 1, _id: 1 };
  }
  return { createdAt: -1, _id: -1 };
}

export function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

async function findPage(filter, { page, limit, sort }) {
  const [items, totalCount] = await Promise.all([
    CateringPackage.find(filter)
      .sort(buildPackageSort(sort))
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CateringPackage.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPagination(totalCount, page, limit),
  };
}

export default {
  create(data) {
    return CateringPackage.create(data);
  },

  countByCategory(categoryId) {
    return CateringPackage.countDocuments({ categoryId });
  },

  findOwnedById(id, managerId) {
    return CateringPackage.findOne({ _id: id, managerId }).lean();
  },

  findPublishedById(id, activeCategoryIds) {
    return CateringPackage.findOne({
      _id: id,
      status: 'published',
      categoryId: { $in: activeCategoryIds },
    }).lean();
  },

  listPublished(filters) {
    const filter = buildPackageFilter({
      ...filters,
      status: 'published',
      categoryIds: filters.activeCategoryIds,
    });
    return findPage(filter, filters);
  },

  listByManager(filters) {
    const filter = buildPackageFilter({
      ...filters,
      managerId: filters.managerId,
    });
    return findPage(filter, filters);
  },

  updateOwned(id, managerId, changes) {
    return CateringPackage.findOneAndUpdate(
      { _id: id, managerId, status: { $ne: 'archived' } },
      { $set: changes },
      { new: true, runValidators: true },
    ).lean();
  },

  archiveOwned(id, managerId) {
    return CateringPackage.findOneAndUpdate(
      { _id: id, managerId },
      { $set: { status: 'archived' } },
      { new: true, runValidators: true },
    ).lean();
  },

  addMenuItem(id, managerId, menuItem) {
    return CateringPackage.findOneAndUpdate(
      { _id: id, managerId, status: { $ne: 'archived' } },
      { $push: { menuItems: menuItem } },
      { new: true, runValidators: true },
    ).lean();
  },

  updateMenuItem(id, managerId, menuItemId, changes) {
    const updates = Object.fromEntries(
      Object.entries(changes).map(([key, value]) => [`menuItems.$.${key}`, value]),
    );
    return CateringPackage.findOneAndUpdate(
      {
        _id: id,
        managerId,
        status: { $ne: 'archived' },
        'menuItems._id': menuItemId,
      },
      { $set: updates },
      { new: true, runValidators: true },
    ).lean();
  },

  removeMenuItem(id, managerId, menuItemId) {
    return CateringPackage.findOneAndUpdate(
      {
        _id: id,
        managerId,
        status: { $ne: 'archived' },
        'menuItems._id': menuItemId,
      },
      { $pull: { menuItems: { _id: menuItemId } } },
      { new: true },
    ).lean();
  },
};
