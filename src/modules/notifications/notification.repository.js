import Notification from './notification.model.js';

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

export default {
  async listForCustomer(customerId, { page, limit }) {
    const filter = { customerId };
    const [items, totalCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
    ]);

    return {
      items,
      pagination: buildPagination(totalCount, page, limit),
    };
  },

  createIfAbsent(data) {
    return Notification.findOneAndUpdate({
      bookingId: data.bookingId,
      type: data.type,
    }, {
      $setOnInsert: data,
    }, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    }).lean();
  },

  markAsRead(id, customerId) {
    return Notification.findOneAndUpdate({
      _id: id,
      customerId,
    }, {
      $set: {
        isRead: true,
        readAt: new Date(),
      },
    }, {
      new: true,
      runValidators: true,
    }).lean();
  },

  async markAllAsRead(customerId) {
    const result = await Notification.updateMany({
      customerId,
      isRead: false,
    }, {
      $set: {
        isRead: true,
        readAt: new Date(),
      },
    });
    return { updatedCount: result.modifiedCount };
  },
};
