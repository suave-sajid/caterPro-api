import Notification from './notification.model.js';

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

export function buildNotificationRecipientFilter(recipientRole, recipientId) {
  const currentRecipient = { recipientRole, recipientId };
  if (recipientRole !== 'customer') return currentRecipient;

  return {
    $or: [
      currentRecipient,
      { customerId: recipientId, recipientRole: { $exists: false } },
    ],
  };
}

function withRecipient(filter, recipientRole, recipientId) {
  return {
    ...filter,
    ...buildNotificationRecipientFilter(recipientRole, recipientId),
  };
}

export default {
  async listForRecipient(recipientRole, recipientId, { page, limit }) {
    const filter = buildNotificationRecipientFilter(recipientRole, recipientId);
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

  listForCustomer(customerId, query) {
    return this.listForRecipient('customer', customerId, query);
  },

  countUnreadForRecipient(recipientRole, recipientId) {
    return Notification.countDocuments({
      ...buildNotificationRecipientFilter(recipientRole, recipientId),
      isRead: false,
    });
  },

  countUnreadForCustomer(customerId) {
    return this.countUnreadForRecipient('customer', customerId);
  },

  createIfAbsent(data) {
    return Notification.findOneAndUpdate({
      recipientRole: data.recipientRole,
      recipientId: data.recipientId,
      eventKey: data.eventKey,
    }, {
      $setOnInsert: data,
    }, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    }).lean();
  },

  markAsRead(id, recipientRole, recipientId) {
    return Notification.findOneAndUpdate({
      _id: id,
      ...buildNotificationRecipientFilter(recipientRole, recipientId),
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

  async markAllAsRead(recipientRole, recipientId) {
    const result = await Notification.updateMany({
      ...buildNotificationRecipientFilter(recipientRole, recipientId),
      isRead: false,
    }, {
      $set: {
        isRead: true,
        readAt: new Date(),
      },
    });
    return { updatedCount: result.modifiedCount };
  },

  deleteForRecipient(id, recipientRole, recipientId) {
    return Notification.deleteOne(
      withRecipient({ _id: id }, recipientRole, recipientId),
    );
  },

  deleteForCustomer(id, customerId) {
    return this.deleteForRecipient(id, 'customer', customerId);
  },
};
