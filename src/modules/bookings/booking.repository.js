import Booking from './booking.model.js';
import CateringPackage from '../packages/package.model.js';

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

export function buildCustomerBookingCountPipeline(customerIds) {
  return [
    { $match: { customerId: { $in: customerIds } } },
    {
      $group: {
        _id: '$customerId',
        totalBookings: { $sum: 1 },
      },
    },
  ];
}

export function buildCustomerBookingHistoryPipeline(
  customerId,
  { page, limit },
  packageCollectionName = 'cateringpackages',
) {
  return [
    { $match: { customerId } },
    {
      $facet: {
        items: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $lookup: {
              from: packageCollectionName,
              localField: 'packageId',
              foreignField: '_id',
              as: 'package',
            },
          },
          { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              packageName: { $ifNull: ['$package.name', 'Removed package'] },
              eventDate: 1,
              guestCount: 1,
              totalPrice: 1,
              bookingStatus: 1,
              paymentStatus: 1,
              createdAt: 1,
            },
          },
        ],
        total: [{ $count: 'count' }],
      },
    },
  ];
}

async function findPage(bookingModel, filter, { page, limit }) {
  const [items, totalCount] = await Promise.all([
    bookingModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    bookingModel.countDocuments(filter),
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

export function buildCustomerDashboardPipeline(customerId) {
  return [
    { $match: { customerId } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalBookings: { $sum: 1 },
              pendingRequests: {
                $sum: { $cond: [{ $eq: ['$bookingStatus', 'pending'] }, 1, 0] },
              },
              confirmedBookings: {
                $sum: { $cond: [{ $eq: ['$bookingStatus', 'confirmed'] }, 1, 0] },
              },
              completedEvents: {
                $sum: { $cond: [{ $eq: ['$bookingStatus', 'completed'] }, 1, 0] },
              },
              totalAmountPaid: {
                $sum: {
                  $cond: [
                    { $eq: ['$paymentStatus', 'paid'] },
                    '$totalPrice',
                    0,
                  ],
                },
              },
            },
          },
          { $project: { _id: 0 } },
        ],
        recentBookings: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 5 },
        ],
      },
    },
  ];
}

export function createBookingRepository({
  bookingModel = Booking,
  packages = CateringPackage,
} = {}) {
  return {
    create(data) {
      return bookingModel.create(data);
    },

    findForCustomer(id, customerId) {
      return bookingModel.findOne({ _id: id, customerId }).lean();
    },

    findForManager(id, managerId) {
      return bookingModel.findOne({ _id: id, managerId }).lean();
    },

    listForCustomer(customerId, pagination) {
      return findPage(bookingModel, { customerId }, pagination);
    },

    countByCustomerIds(customerIds) {
      if (customerIds.length === 0) return Promise.resolve([]);
      return bookingModel.aggregate(buildCustomerBookingCountPipeline(customerIds));
    },

    async listCustomerHistory(customerId, pagination) {
      const [result = {}] = await bookingModel.aggregate(
        buildCustomerBookingHistoryPipeline(
          customerId,
          pagination,
          packages.collection.name,
        ),
      );
      const totalCount = result.total?.[0]?.count ?? 0;
      return {
        items: result.items ?? [],
        pagination: buildPagination(
          totalCount,
          pagination.page,
          pagination.limit,
        ),
      };
    },

    async dashboardForCustomer(customerId) {
      const [result = {}] = await bookingModel.aggregate(
        buildCustomerDashboardPipeline(customerId),
      );
      return {
        ...(result.summary?.[0] ?? {
          totalBookings: 0,
          pendingRequests: 0,
          confirmedBookings: 0,
          completedEvents: 0,
          totalAmountPaid: 0,
        }),
        recentBookings: result.recentBookings ?? [],
      };
    },

    listForManager(managerId, pagination) {
      return findPage(bookingModel, { managerId }, pagination);
    },

    listAll(pagination) {
      return findPage(bookingModel, {}, pagination);
    },

    listAdmin(filters, customerIds) {
      return findPage(bookingModel, buildAdminFilter(filters, customerIds), filters);
    },

    findForAdmin(id) {
      return bookingModel.findById(id).lean();
    },

    listTransactions({ page, limit, paymentStatus }) {
      return findPage(bookingModel, paymentStatus ? { paymentStatus } : {}, { page, limit });
    },

    listAwaitingPayment({ page, limit }) {
      return findPage(bookingModel, {
        bookingStatus: 'completed',
        paymentStatus: 'due',
      }, { page, limit });
    },

    updateStatus(id, ownership, currentStatuses, changes) {
      return bookingModel.findOneAndUpdate({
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
}

export default createBookingRepository();
