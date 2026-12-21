import mongoose from 'mongoose';
import Category from '../categories/category.model.js';
import CateringPackage from './package.model.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildPackageFilter({
  status,
  categoryId,
  categoryIds,
  search,
  minPrice,
  maxPrice,
  managerId,
}) {
  const filter = {};

  if (status) filter.status = status;
  if (managerId) filter.managerId = managerId;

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

export function buildAssistantPackageFilter({ activeCategoryIds, guestCount, budget }) {
  const filter = {
    status: 'published',
    categoryId: { $in: activeCategoryIds },
  };

  if (guestCount !== undefined) {
    filter.minimumGuestCount = { $lte: guestCount };
  }
  if (guestCount !== undefined && budget !== undefined) {
    filter.pricePerPerson = { $lte: budget / guestCount };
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

export function buildCategoryPackageCountsPipeline(categoryIds) {
  return [
    { $match: { categoryId: { $in: categoryIds } } },
    {
      $group: {
        _id: '$categoryId',
        packageCount: { $sum: 1 },
      },
    },
  ];
}

function buildAdminPackageFilter(filters) {
  const filter = buildPackageFilter(filters);
  if (filters.categoryId) {
    filter.categoryId = new mongoose.Types.ObjectId(filters.categoryId);
  }
  return filter;
}

export function buildAdminPackageListPipeline(
  filters,
  {
    categoryCollectionName = Category.collection.name,
    userCollectionName = 'user',
  } = {},
) {
  const categoryMatch = buildAdminPackageFilter(filters);

  return [
    { $match: categoryMatch },
    { $sort: buildPackageSort(filters.sort) },
    { $skip: (filters.page - 1) * filters.limit },
    { $limit: filters.limit },
    {
      $lookup: {
        from: categoryCollectionName,
        localField: 'categoryId',
        foreignField: '_id',
        as: 'category',
      },
    },
    { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: userCollectionName,
        let: { managerId: '$managerId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $or: [
                  { $eq: ['$id', '$$managerId'] },
                  { $eq: [{ $toString: '$_id' }, '$$managerId'] },
                ],
              },
            },
          },
          { $project: { _id: 1, id: 1, name: 1, email: 1, image: 1 } },
          { $limit: 1 },
        ],
        as: 'manager',
      },
    },
    { $unwind: { path: '$manager', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        name: 1,
        images: 1,
        category: {
          $cond: [
            { $ifNull: ['$category._id', false] },
            {
              id: { $toString: '$category._id' },
              name: '$category.name',
              image: { $ifNull: ['$category.image', null] },
              isActive: '$category.isActive',
            },
            null,
          ],
        },
        pricePerPerson: 1,
        manager: {
          $cond: [
            { $ifNull: ['$manager._id', false] },
            {
              id: {
                $ifNull: ['$manager.id', { $toString: '$manager._id' }],
              },
              name: { $ifNull: ['$manager.name', null] },
              email: { $ifNull: ['$manager.email', null] },
              image: { $ifNull: ['$manager.image', null] },
            },
            null,
          ],
        },
        status: 1,
        createdAt: 1,
      },
    },
  ];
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

  countByCategoryIds(categoryIds) {
    if (categoryIds.length === 0) return Promise.resolve([]);
    return CateringPackage.aggregate(
      buildCategoryPackageCountsPipeline(categoryIds),
    );
  },

  findById(id) {
    return CateringPackage.findById(id).lean();
  },

  findIdsBySearch(search) {
    return CateringPackage.distinct('_id', buildPackageFilter({ search }));
  },

  listPublished(filters) {
    const filter = buildPackageFilter({
      ...filters,
      status: 'published',
      categoryIds: filters.activeCategoryIds,
    });
    return findPage(filter, filters);
  },

  listAssistantCandidates({ activeCategoryIds, guestCount, budget }) {
    const filter = buildAssistantPackageFilter({
      activeCategoryIds,
      guestCount,
      budget,
    });
    return CateringPackage.find(filter)
      .select('_id name description additionalInformation categoryId pricePerPerson minimumGuestCount menuItems')
      .sort({ pricePerPerson: 1, _id: 1 })
      .limit(40)
      .lean();
  },

  listAll(filters) {
    const filter = buildPackageFilter(filters);
    return findPage(filter, filters);
  },

  async listAdmin(filters) {
    const filter = buildAdminPackageFilter(filters);
    const [items, totalCount] = await Promise.all([
      CateringPackage.aggregate(buildAdminPackageListPipeline(filters)),
      CateringPackage.countDocuments(filter),
    ]);

    return {
      items,
      pagination: buildPagination(totalCount, filters.page, filters.limit),
    };
  },

  updateById(id, managerId, changes) {
    return CateringPackage.findOneAndUpdate(
      { _id: id, managerId, status: { $ne: 'archived' } },
      { $set: changes },
      { new: true, runValidators: true },
    ).lean();
  },

  adminUpdateById(id, changes) {
    return CateringPackage.findOneAndUpdate(
      { _id: id, status: { $ne: 'archived' } },
      { $set: changes },
      { new: true, runValidators: true },
    ).lean();
  },

  archiveById(id, managerId) {
    return CateringPackage.findOneAndUpdate(
      { _id: id, managerId },
      { $set: { status: 'archived' } },
      { new: true, runValidators: true },
    ).lean();
  },

  adminArchiveById(id) {
    return CateringPackage.findOneAndUpdate(
      { _id: id },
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
