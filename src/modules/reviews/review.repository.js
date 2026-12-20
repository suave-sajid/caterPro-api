import Review from './review.model.js';

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

export function createReviewRepository({ reviewModel = Review } = {}) {
  return {
    create(data) {
      return reviewModel.create(data);
    },

    findForCustomer(id, customerId) {
      return reviewModel.findOne({ _id: id, customerId }).lean();
    },

    findForBooking(bookingId, customerId) {
      return reviewModel.findOne({ bookingId, customerId }).lean();
    },

    async listForCustomer(customerId, { page, limit }) {
      const filter = { customerId };
      const [items, totalCount] = await Promise.all([
        reviewModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        reviewModel.countDocuments(filter),
      ]);

      return {
        items,
        pagination: buildPagination(totalCount, page, limit),
      };
    },

    async listForAdmin({ page, limit, isHidden }) {
      const filter = {};
      if (typeof isHidden === 'boolean') filter.isHidden = isHidden;
      const [items, totalCount] = await Promise.all([
        reviewModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        reviewModel.countDocuments(filter),
      ]);

      return {
        items,
        pagination: buildPagination(totalCount, page, limit),
      };
    },

    listFeatured(limit) {
      return reviewModel.find({ isHidden: false, rating: { $gte: 4 } })
        .sort({ rating: -1, createdAt: -1, _id: -1 })
        .limit(limit)
        .lean();
    },

    updateForCustomer(id, customerId, changes) {
      const editable = {};
      if (Object.hasOwn(changes, 'rating')) editable.rating = changes.rating;
      if (Object.hasOwn(changes, 'comment')) editable.comment = changes.comment;
      return reviewModel.findOneAndUpdate(
        { _id: id, customerId },
        { $set: editable },
        { new: true, runValidators: true },
      ).lean();
    },

    deleteForCustomer(id, customerId) {
      return reviewModel.findOneAndDelete({ _id: id, customerId }).lean();
    },

    hideForAdmin(id) {
      return reviewModel.findByIdAndUpdate(
        id,
        { $set: { isHidden: true } },
        { new: true, runValidators: true },
      ).lean();
    },
  };
}

export default createReviewRepository();
