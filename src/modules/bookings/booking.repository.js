import Booking from './booking.model.js';

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

async function findPage(filter, { page, limit }) {
  const [items, totalCount] = await Promise.all([
    Booking.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Booking.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPagination(totalCount, page, limit),
  };
}

export function buildAdminFilter({
  managerId,
  eventDateFrom,
  eventDateTo,
  bookingStatus,
  paymentStatus,
}, customerIds) {
  const filter = {};
  if (managerId) filter.managerId = managerId;
  if (bookingStatus) filter.bookingStatus = bookingStatus;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (customerIds) filter.customerId = { $in: customerIds };

  if (eventDateFrom || eventDateTo) {
    filter.eventDate = {};
    if (eventDateFrom) filter.eventDate.$gte = eventDateFrom;
    if (eventDateTo) filter.eventDate.$lte = eventDateTo;
  }
  return filter;
}

export default {
  create(data) {
    return Booking.create(data);
  },

  findForCustomer(id, customerId) {
    return Booking.findOne({ _id: id, customerId }).lean();
  },

  findForManager(id, managerId) {
    return Booking.findOne({ _id: id, managerId }).lean();
  },

  listForCustomer(customerId, pagination) {
    return findPage({ customerId }, pagination);
  },

  listForManager(managerId, pagination) {
    return findPage({ managerId }, pagination);
  },

  listAll(pagination) {
    return findPage({}, pagination);
  },

  listAdmin(filters, customerIds) {
    return findPage(buildAdminFilter(filters, customerIds), filters);
  },

  findForAdmin(id) {
    return Booking.findById(id).lean();
  },

  listTransactions({ page, limit, paymentStatus }) {
    return findPage(paymentStatus ? { paymentStatus } : {}, { page, limit });
  },

  listAwaitingPayment({ page, limit }) {
    return findPage({
      bookingStatus: 'completed',
      paymentStatus: 'due',
    }, { page, limit });
  },

  updateStatus(id, ownership, currentStatuses, changes) {
    return Booking.findOneAndUpdate({
      _id: id,
      ...ownership,
      bookingStatus: { $in: currentStatuses },
    }, {
      $set: changes,
    }, {
      new: true,
      runValidators: true,
    }).lean();
  },
};
