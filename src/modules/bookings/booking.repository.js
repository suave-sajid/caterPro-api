import mongoose from 'mongoose';
import Booking from './booking.model.js';
import CateringPackage from '../packages/package.model.js';
import Payment from '../payments/payment.model.js';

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
}, searchMatches) {
  const filter = {};
  if (managerId) filter.managerId = managerId;
  if (bookingStatus) filter.bookingStatus = bookingStatus;
  if (paymentStatus) filter.paymentStatus = paymentStatus;

  if (Array.isArray(searchMatches)) {
    filter.customerId = { $in: searchMatches };
  } else if (searchMatches) {
    const alternatives = [];
    if (searchMatches.customerIds?.length) {
      alternatives.push({ customerId: { $in: searchMatches.customerIds } });
    }
    if (searchMatches.managerIds?.length) {
      alternatives.push({ managerId: { $in: searchMatches.managerIds } });
    }
    if (searchMatches.packageIds?.length) {
      alternatives.push({ packageId: { $in: searchMatches.packageIds } });
    }
    if (/^[a-f\d]{24}$/i.test(searchMatches.bookingId ?? '')) {
      alternatives.push({
        _id: new mongoose.Types.ObjectId(searchMatches.bookingId),
      });
    }
    if (alternatives.length > 0) {
      filter.$or = alternatives;
    } else {
      filter._id = { $in: [] };
    }
  }

  if (eventDateFrom || eventDateTo) {
    filter.eventDate = {};
    if (eventDateFrom) filter.eventDate.$gte = eventDateFrom;
    if (eventDateTo) filter.eventDate.$lte = eventDateTo;
  }
  return filter;
}

function buildAdminBookingRelationsPipeline({
  userCollectionName = 'user',
  packageCollectionName = CateringPackage.collection.name,
} = {}) {
  return [
    {
      $lookup: {
        from: userCollectionName,
        let: { participantId: '$customerId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $or: [
                  { $eq: ['$id', '$$participantId'] },
                  { $eq: [{ $toString: '$_id' }, '$$participantId'] },
                ],
              },
            },
          },
          {
            $project: {
              _id: 1,
              id: { $ifNull: ['$id', { $toString: '$_id' }] },
              name: { $ifNull: ['$name', null] },
              email: { $ifNull: ['$email', null] },
              image: { $ifNull: ['$image', null] },
            },
          },
          { $limit: 1 },
        ],
        as: 'customer',
      },
    },
    { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: userCollectionName,
        let: { participantId: '$managerId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $or: [
                  { $eq: ['$id', '$$participantId'] },
                  { $eq: [{ $toString: '$_id' }, '$$participantId'] },
                ],
              },
            },
          },
          {
            $project: {
              _id: 1,
              id: { $ifNull: ['$id', { $toString: '$_id' }] },
              name: { $ifNull: ['$name', null] },
              email: { $ifNull: ['$email', null] },
              image: { $ifNull: ['$image', null] },
            },
          },
          { $limit: 1 },
        ],
        as: 'manager',
      },
    },
    { $unwind: { path: '$manager', preserveNullAndEmptyArrays: true } },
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
        customer: {
          $cond: [
            { $ifNull: ['$customer._id', false] },
            {
              id: '$customer.id',
              name: '$customer.name',
              email: '$customer.email',
              image: '$customer.image',
            },
            null,
          ],
        },
        manager: {
          $cond: [
            { $ifNull: ['$manager._id', false] },
            {
              id: '$manager.id',
              name: '$manager.name',
              email: '$manager.email',
              image: '$manager.image',
            },
            null,
          ],
        },
        package: {
          $cond: [
            { $ifNull: ['$package._id', false] },
            {
              id: { $toString: '$package._id' },
              name: { $ifNull: ['$package.name', null] },
              images: { $ifNull: ['$package.images', []] },
              pricePerPerson: { $ifNull: ['$package.pricePerPerson', null] },
            },
            null,
          ],
        },
        eventDate: 1,
        eventLocation: 1,
        guestCount: 1,
        totalPrice: 1,
        specialRequests: { $ifNull: ['$specialRequests', ''] },
        bookingStatus: 1,
        paymentStatus: 1,
        createdAt: { $ifNull: ['$createdAt', null] },
        updatedAt: 1,
      },
    },
  ];
}

export function buildAdminBookingListPipeline(
  filters,
  searchMatches,
  options,
) {
  return [
    { $match: buildAdminFilter(filters, searchMatches) },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: (filters.page - 1) * filters.limit },
    { $limit: filters.limit },
    ...buildAdminBookingRelationsPipeline(options),
  ];
}

export function buildAdminBookingDetailsPipeline(id, options) {
  return [
    { $match: { _id: new mongoose.Types.ObjectId(id) } },
    ...buildAdminBookingRelationsPipeline(options),
  ];
}

export function buildManagerBookingFilter(managerId, {
  bookingStatus,
  eventDateFrom,
  eventDateTo,
  customerIds,
} = {}) {
  const filter = { managerId };
  if (bookingStatus) filter.bookingStatus = bookingStatus;
  if (Array.isArray(customerIds)) filter.customerId = { $in: customerIds };

  if (eventDateFrom || eventDateTo) {
    filter.eventDate = {};
    if (eventDateFrom) filter.eventDate.$gte = eventDateFrom;
    if (eventDateTo) filter.eventDate.$lte = eventDateTo;
  }
  return filter;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildManagerEventFilter(managerId, filters = {}, searchMatches) {
  const resolvedEventStatus = { $ifNull: ['$eventStatus', '$bookingStatus'] };
  const filter = {
    managerId,
    bookingStatus: { $in: ['confirmed', 'completed'] },
    $expr: filters.eventStatus
      ? { $eq: [resolvedEventStatus, filters.eventStatus] }
      : {
        $in: [
          resolvedEventStatus,
          ['confirmed', 'preparation', 'in_progress'],
        ],
      },
  };

  if (filters.eventDateFrom || filters.eventDateTo) {
    filter.eventDate = {};
    if (filters.eventDateFrom) filter.eventDate.$gte = filters.eventDateFrom;
    if (filters.eventDateTo) filter.eventDate.$lte = filters.eventDateTo;
  }

  if (searchMatches) {
    const alternatives = [];
    if (searchMatches.customerIds?.length) {
      alternatives.push({ customerId: { $in: searchMatches.customerIds } });
    }
    if (searchMatches.packageIds?.length) {
      alternatives.push({ packageId: { $in: searchMatches.packageIds } });
    }
    if (searchMatches.search) {
      alternatives.push({
        eventLocation: new RegExp(escapeRegex(searchMatches.search), 'i'),
      });
    }
    filter.$or = alternatives.length > 0
      ? alternatives
      : [{ _id: { $in: [] } }];
  }

  return filter;
}

function buildManagerBookingRelationsPipeline({
  userCollectionName = 'user',
  packageCollectionName = CateringPackage.collection.name,
  includeMenuItems = false,
} = {}) {
  const packageProjection = {
    _id: 1,
    name: { $ifNull: ['$name', null] },
    images: { $ifNull: ['$images', []] },
  };
  const packageView = {
    id: { $toString: '$package._id' },
    name: '$package.name',
    images: '$package.images',
  };
  if (includeMenuItems) {
    packageProjection.menuItems = { $ifNull: ['$menuItems', []] };
    packageView.menuItems = '$package.menuItems';
  }

  return [
    {
      $lookup: {
        from: userCollectionName,
        let: { customerId: '$customerId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $or: [
                  { $eq: ['$id', '$$customerId'] },
                  { $eq: [{ $toString: '$_id' }, '$$customerId'] },
                ],
              },
            },
          },
          {
            $project: {
              _id: 1,
              id: { $ifNull: ['$id', { $toString: '$_id' }] },
              name: { $ifNull: ['$name', null] },
            },
          },
          { $limit: 1 },
        ],
        as: 'customer',
      },
    },
    { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: packageCollectionName,
        let: {
          packageId: '$packageId',
          bookingManagerId: '$managerId',
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$_id', '$$packageId'] },
                  { $eq: ['$managerId', '$$bookingManagerId'] },
                ],
              },
            },
          },
          {
            $project: {
              ...packageProjection,
            },
          },
          { $limit: 1 },
        ],
        as: 'package',
      },
    },
    { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        customer: {
          $cond: [
            { $ifNull: ['$customer._id', false] },
            { id: '$customer.id', name: '$customer.name' },
            null,
          ],
        },
        package: {
          $cond: [
            { $ifNull: ['$package._id', false] },
            packageView,
            null,
          ],
        },
        eventDate: 1,
        eventLocation: 1,
        guestCount: 1,
        totalPrice: 1,
        pricePerPerson: {
          $cond: [
            { $gt: ['$guestCount', 0] },
            { $divide: ['$totalPrice', '$guestCount'] },
            null,
          ],
        },
        specialRequests: { $ifNull: ['$specialRequests', ''] },
        bookingStatus: 1,
        eventStatus: { $ifNull: ['$eventStatus', '$bookingStatus'] },
        paymentStatus: 1,
        createdAt: { $ifNull: ['$createdAt', null] },
      },
    },
  ];
}

export function buildManagerBookingListPipeline(managerId, filters, options) {
  return [
    { $match: buildManagerBookingFilter(managerId, filters) },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: (filters.page - 1) * filters.limit },
    { $limit: filters.limit },
    ...buildManagerBookingRelationsPipeline(options),
  ];
}

export function buildManagerBookingDetailsPipeline(id, managerId, options) {
  return [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id),
        managerId,
      },
    },
    ...buildManagerBookingRelationsPipeline({
      ...options,
      includeMenuItems: true,
    }),
  ];
}

export function buildManagerEventListPipeline(
  managerId,
  filters,
  searchMatches,
  options,
) {
  return [
    { $match: buildManagerEventFilter(managerId, filters, searchMatches) },
    { $sort: { eventDate: 1, _id: 1 } },
    { $skip: (filters.page - 1) * filters.limit },
    { $limit: filters.limit },
    ...buildManagerBookingRelationsPipeline(options),
  ];
}

export function buildManagerEventDetailsPipeline(id, managerId, options) {
  return [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id),
        managerId,
        bookingStatus: { $in: ['confirmed', 'completed'] },
        $expr: {
          $in: [
            { $ifNull: ['$eventStatus', '$bookingStatus'] },
            ['confirmed', 'preparation', 'in_progress', 'completed'],
          ],
        },
      },
    },
    ...buildManagerBookingRelationsPipeline({
      ...options,
      includeMenuItems: true,
    }),
  ];
}

export function buildAdminTransactionFilter({ paymentStatus }, searchMatches) {
  const filter = {};
  if (paymentStatus) filter.paymentStatus = paymentStatus;

  if (searchMatches) {
    const alternatives = [];
    if (searchMatches.customerIds?.length) {
      alternatives.push({ customerId: { $in: searchMatches.customerIds } });
    }
    if (searchMatches.packageIds?.length) {
      alternatives.push({ packageId: { $in: searchMatches.packageIds } });
    }
    if (/^[a-f\d]{24}$/i.test(searchMatches.bookingId ?? '')) {
      alternatives.push({
        _id: new mongoose.Types.ObjectId(searchMatches.bookingId),
      });
    }
    filter.$or = alternatives.length > 0 ? alternatives : [{ _id: { $in: [] } }];
  }

  return filter;
}

function buildAdminTransactionRelationsPipeline({
  userCollectionName = 'user',
  packageCollectionName = CateringPackage.collection.name,
  paymentCollectionName = Payment.collection.name,
} = {}) {
  return [
    {
      $lookup: {
        from: userCollectionName,
        let: { customerId: '$customerId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $or: [
                  { $eq: ['$id', '$$customerId'] },
                  { $eq: [{ $toString: '$_id' }, '$$customerId'] },
                ],
              },
            },
          },
          {
            $project: {
              _id: 0,
              id: { $ifNull: ['$id', { $toString: '$_id' }] },
              name: { $ifNull: ['$name', null] },
              email: { $ifNull: ['$email', null] },
              image: { $ifNull: ['$image', null] },
            },
          },
          { $limit: 1 },
        ],
        as: 'customer',
      },
    },
    { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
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
          {
            $project: {
              _id: 0,
              id: { $ifNull: ['$id', { $toString: '$_id' }] },
              name: { $ifNull: ['$name', null] },
            },
          },
          { $limit: 1 },
        ],
        as: 'manager',
      },
    },
    { $unwind: { path: '$manager', preserveNullAndEmptyArrays: true } },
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
      $lookup: {
        from: paymentCollectionName,
        let: { bookingId: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$bookingId', '$$bookingId'] } } },
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 1 },
          {
            $project: {
              _id: 1,
              amount: 1,
              stripePaymentIntentId: 1,
              paymentMethod: 1,
              paidAt: 1,
              createdAt: 1,
              status: 1,
              refundAmount: 1,
              refundReason: 1,
              refundStatus: 1,
              refundRequestedAt: 1,
              refundedAt: 1,
              stripeRefundId: 1,
            },
          },
        ],
        as: 'payment',
      },
    },
    { $unwind: { path: '$payment', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        transactionId: { $ifNull: ['$payment.stripePaymentIntentId', null] },
        paymentId: {
          $cond: [
            { $ifNull: ['$payment._id', false] },
            { $toString: '$payment._id' },
            null,
          ],
        },
        bookingId: { $toString: '$_id' },
        customer: {
          $cond: [
            { $ifNull: ['$customer.id', false] },
            {
              id: '$customer.id',
              name: '$customer.name',
              email: '$customer.email',
              image: '$customer.image',
            },
            null,
          ],
        },
        manager: {
          $cond: [
            { $ifNull: ['$manager.id', false] },
            {
              id: '$manager.id',
              name: '$manager.name',
            },
            null,
          ],
        },
        package: {
          $cond: [
            { $ifNull: ['$package._id', false] },
            {
              id: { $toString: '$package._id' },
              name: { $ifNull: ['$package.name', null] },
            },
            null,
          ],
        },
        bookingAmount: '$totalPrice',
        paymentAmount: {
          $cond: [
            { $ifNull: ['$payment.amount', false] },
            { $divide: ['$payment.amount', 100] },
            null,
          ],
        },
        paymentMethod: { $ifNull: ['$payment.paymentMethod', null] },
        paymentStatus: { $ifNull: ['$payment.status', '$paymentStatus'] },
        refundStatus: { $ifNull: ['$payment.refundStatus', null] },
        stripeRefundId: { $ifNull: ['$payment.stripeRefundId', null] },
        refundAmount: {
          $cond: [
            { $ifNull: ['$payment.refundAmount', false] },
            { $divide: ['$payment.refundAmount', 100] },
            null,
          ],
        },
        refundReason: { $ifNull: ['$payment.refundReason', null] },
        refundRequestedAt: { $ifNull: ['$payment.refundRequestedAt', null] },
        refundedAt: { $ifNull: ['$payment.refundedAt', null] },
        paymentDate: {
          $ifNull: ['$payment.paidAt', { $ifNull: ['$payment.createdAt', null] }],
        },
        createdAt: { $ifNull: ['$createdAt', null] },
      },
    },
  ];
}

export function buildAdminTransactionListPipeline(
  filters,
  searchMatches,
  options,
) {
  return [
    { $match: buildAdminTransactionFilter(filters, searchMatches) },
    { $sort: { updatedAt: -1, _id: -1 } },
    { $skip: (filters.page - 1) * filters.limit },
    { $limit: filters.limit },
    ...buildAdminTransactionRelationsPipeline(options),
  ];
}

export function buildAdminTransactionDetailsPipeline(id, options) {
  return [
    { $match: { _id: new mongoose.Types.ObjectId(id) } },
    ...buildAdminTransactionRelationsPipeline(options),
  ];
}

export function buildCustomerBookingFilter(customerId, filters = {}) {
  const filter = { customerId };
  if (Array.isArray(filters.bookingStatuses)) {
    filter.bookingStatus = { $in: filters.bookingStatuses };
  } else if (filters.bookingStatus) {
    filter.bookingStatus = filters.bookingStatus;
  }
  if (filters.paymentStatus) filter.paymentStatus = filters.paymentStatus;

  if (filters.eventDateFrom || filters.eventDateTo || filters.eventDateAfter) {
    filter.eventDate = {};
    if (filters.eventDateFrom) filter.eventDate.$gte = filters.eventDateFrom;
    if (filters.eventDateTo) filter.eventDate.$lte = filters.eventDateTo;
    if (filters.eventDateAfter) filter.eventDate.$gt = filters.eventDateAfter;
  }
  return filter;
}

function customerBookingSort(sort = 'created_desc') {
  const sorts = {
    created_desc: { createdAt: -1, _id: -1 },
    created_asc: { createdAt: 1, _id: 1 },
    event_date_asc: { eventDate: 1, _id: 1 },
    event_date_desc: { eventDate: -1, _id: -1 },
  };
  return sorts[sort] ?? sorts.created_desc;
}

function customerBookingRelationsPipeline(packageCollectionName) {
  return [
    {
      $lookup: {
        from: packageCollectionName,
        localField: 'packageId',
        foreignField: '_id',
        as: 'packageRecord',
      },
    },
    { $unwind: { path: '$packageRecord', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        packageId: { $toString: '$packageId' },
        package: {
          id: {
            $ifNull: [
              { $toString: '$packageRecord._id' },
              { $toString: '$packageId' },
            ],
          },
          name: { $ifNull: ['$packageRecord.name', 'Removed package'] },
          description: { $ifNull: ['$packageRecord.description', null] },
          images: { $ifNull: ['$packageRecord.images', []] },
          pricePerPerson: { $ifNull: ['$packageRecord.pricePerPerson', null] },
          minimumGuestCount: { $ifNull: ['$packageRecord.minimumGuestCount', null] },
        },
        eventDate: 1,
        eventLocation: 1,
        guestCount: 1,
        totalPrice: 1,
        specialRequests: { $ifNull: ['$specialRequests', ''] },
        bookingStatus: 1,
        eventStatus: 1,
        paymentStatus: 1,
        createdAt: { $ifNull: ['$createdAt', null] },
        updatedAt: 1,
      },
    },
  ];
}

export function buildCustomerBookingListPipeline(
  customerId,
  filters,
  packageCollectionName = CateringPackage.collection.name,
) {
  return [
    { $match: buildCustomerBookingFilter(customerId, filters) },
    { $sort: customerBookingSort(filters.sort) },
    { $skip: (filters.page - 1) * filters.limit },
    { $limit: filters.limit },
    ...customerBookingRelationsPipeline(packageCollectionName),
  ];
}

export function buildCustomerBookingDetailsPipeline(
  id,
  customerId,
  packageCollectionName = CateringPackage.collection.name,
) {
  return [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id),
        customerId,
      },
    },
    ...customerBookingRelationsPipeline(packageCollectionName),
  ];
}

export function buildUpcomingCustomerBookingsPipeline(
  customerId,
  { limit = 5, now = new Date() } = {},
  packageCollectionName = CateringPackage.collection.name,
) {
  return [
    {
      $match: buildCustomerBookingFilter(customerId, {
        bookingStatuses: ['pending', 'confirmed'],
        eventDateAfter: now,
      }),
    },
    { $sort: { eventDate: 1, _id: 1 } },
    { $limit: limit },
    ...customerBookingRelationsPipeline(packageCollectionName),
  ];
}

function verifiedCustomerPaymentLookup(paymentCollectionName) {
  return {
    $lookup: {
      from: paymentCollectionName,
      let: {
        bookingId: '$_id',
        customerId: '$customerId',
        managerId: '$managerId',
      },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$bookingId', '$$bookingId'] },
                { $eq: ['$customerId', '$$customerId'] },
                { $eq: ['$managerId', '$$managerId'] },
                { $eq: ['$status', 'paid'] },
              ],
            },
          },
        },
        { $project: { _id: 0, amount: 1 } },
      ],
      as: 'verifiedPayments',
    },
  };
}

export function buildCustomerDashboardPipeline(
  customerId,
  {
    packageCollectionName = CateringPackage.collection.name,
    paymentCollectionName = Payment.collection.name,
    now = new Date(),
  } = {},
) {
  return [
    { $match: { customerId } },
    {
      $facet: {
        summary: [
          verifiedCustomerPaymentLookup(paymentCollectionName),
          {
            $addFields: {
              verifiedPaidAmount: {
                $divide: [
                  {
                    $ifNull: [
                      { $sum: '$verifiedPayments.amount' },
                      0,
                    ],
                  },
                  100,
                ],
              },
            },
          },
          {
            $group: {
              _id: null,
              totalBookings: { $sum: 1 },
              pendingBookingRequests: {
                $sum: { $cond: [{ $eq: ['$bookingStatus', 'pending'] }, 1, 0] },
              },
              confirmedBookings: {
                $sum: { $cond: [{ $eq: ['$bookingStatus', 'confirmed'] }, 1, 0] },
              },
              completedBookings: {
                $sum: { $cond: [{ $eq: ['$bookingStatus', 'completed'] }, 1, 0] },
              },
              cancelledBookings: {
                $sum: { $cond: [{ $eq: ['$bookingStatus', 'cancelled'] }, 1, 0] },
              },
              totalAmountPaid: { $sum: '$verifiedPaidAmount' },
              outstandingPaymentAmount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ['$bookingStatus', 'completed'] },
                        { $eq: ['$paymentStatus', 'due'] },
                        { $eq: [{ $size: '$verifiedPayments' }, 0] },
                      ],
                    },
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
          ...customerBookingRelationsPipeline(packageCollectionName),
        ],
        upcomingBookings: [
          {
            $match: buildCustomerBookingFilter(customerId, {
              bookingStatuses: ['pending', 'confirmed'],
              eventDateAfter: now,
            }),
          },
          { $sort: { eventDate: 1, _id: 1 } },
          { $limit: 5 },
          ...customerBookingRelationsPipeline(packageCollectionName),
        ],
      },
    },
  ];
}

export function createBookingRepository({
  bookingModel = Booking,
  packages = CateringPackage,
  payments = Payment,
} = {}) {
  return {
    create(data) {
      return bookingModel.create(data);
    },

    findForCustomer(id, customerId) {
      return bookingModel.findOne({ _id: id, customerId }).lean();
    },

    async findCustomerDetails(id, customerId) {
      const [booking] = await bookingModel.aggregate(
        buildCustomerBookingDetailsPipeline(
          id,
          customerId,
          packages.collection.name,
        ),
      );
      return booking ?? null;
    },

    findForManager(id, managerId) {
      return bookingModel.findOne({ _id: id, managerId }).lean();
    },

    findById(id) {
      return bookingModel.findById(id).lean();
    },

    async listForCustomer(customerId, filters) {
      const filter = buildCustomerBookingFilter(customerId, filters);
      const [items, totalCount] = await Promise.all([
        bookingModel.aggregate(
          buildCustomerBookingListPipeline(
            customerId,
            filters,
            packages.collection.name,
          ),
        ),
        bookingModel.countDocuments(filter),
      ]);
      return {
        items,
        pagination: buildPagination(totalCount, filters.page, filters.limit),
      };
    },

    listUpcomingForCustomer(customerId, options) {
      return bookingModel.aggregate(
        buildUpcomingCustomerBookingsPipeline(
          customerId,
          options,
          packages.collection.name,
        ),
      );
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

    async dashboardForCustomer(customerId, now = new Date()) {
      const [result = {}] = await bookingModel.aggregate(
        buildCustomerDashboardPipeline(customerId, {
          paymentCollectionName: payments.collection.name,
          packageCollectionName: packages.collection.name,
          now,
        }),
      );
      const summary = result.summary?.[0] ?? {};
      return {
        totalBookings: summary.totalBookings ?? 0,
        pendingBookingRequests: summary.pendingBookingRequests ?? 0,
        pendingRequests: summary.pendingBookingRequests ?? 0,
        confirmedBookings: summary.confirmedBookings ?? 0,
        completedBookings: summary.completedBookings ?? 0,
        completedEvents: summary.completedBookings ?? 0,
        cancelledBookings: summary.cancelledBookings ?? 0,
        totalAmountPaid: summary.totalAmountPaid ?? 0,
        outstandingPaymentAmount: summary.outstandingPaymentAmount ?? 0,
        upcomingBookings: result.upcomingBookings ?? [],
        recentBookings: result.recentBookings ?? [],
      };
    },

    async listForManager(managerId, filters) {
      const filter = buildManagerBookingFilter(managerId, filters);
      const [items, totalCount] = await Promise.all([
        bookingModel.aggregate(
          buildManagerBookingListPipeline(managerId, filters, {
            packageCollectionName: packages.collection.name,
          }),
        ),
        bookingModel.countDocuments(filter),
      ]);
      return {
        items,
        pagination: buildPagination(totalCount, filters.page, filters.limit),
      };
    },

    async findManagerDetails(id, managerId) {
      const [booking] = await bookingModel.aggregate(
        buildManagerBookingDetailsPipeline(id, managerId, {
          packageCollectionName: packages.collection.name,
        }),
      );
      return booking ?? null;
    },

    async listManagerEvents(managerId, filters, searchMatches) {
      const filter = buildManagerEventFilter(managerId, filters, searchMatches);
      const [items, totalCount] = await Promise.all([
        bookingModel.aggregate(
          buildManagerEventListPipeline(
            managerId,
            filters,
            searchMatches,
            { packageCollectionName: packages.collection.name },
          ),
        ),
        bookingModel.countDocuments(filter),
      ]);
      return {
        items,
        pagination: buildPagination(totalCount, filters.page, filters.limit),
      };
    },

    async findManagerEventDetails(id, managerId) {
      const [booking] = await bookingModel.aggregate(
        buildManagerEventDetailsPipeline(id, managerId, {
          packageCollectionName: packages.collection.name,
        }),
      );
      return booking ?? null;
    },

    updateEventProgress(id, managerId, currentEventStatus, changes) {
      const expectedStatus = currentEventStatus === 'confirmed'
        ? {
          $or: [
            { eventStatus: 'confirmed' },
            { eventStatus: { $exists: false } },
          ],
        }
        : { eventStatus: currentEventStatus };

      return bookingModel.findOneAndUpdate({
        _id: id,
        managerId,
        bookingStatus: 'confirmed',
        ...expectedStatus,
      }, {
        $set: changes,
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    listAll(pagination) {
      return findPage(bookingModel, {}, pagination);
    },

    async listAdmin(filters, searchMatches) {
      const filter = buildAdminFilter(filters, searchMatches);
      const [items, totalCount] = await Promise.all([
        bookingModel.aggregate(
          buildAdminBookingListPipeline(filters, searchMatches, {
            packageCollectionName: packages.collection.name,
          }),
        ),
        bookingModel.countDocuments(filter),
      ]);
      return {
        items,
        pagination: buildPagination(totalCount, filters.page, filters.limit),
      };
    },

    findForAdmin(id) {
      return bookingModel.findById(id).lean();
    },

    async findAdminDetails(id) {
      const [booking] = await bookingModel.aggregate(
        buildAdminBookingDetailsPipeline(id, {
          packageCollectionName: packages.collection.name,
        }),
      );
      return booking ?? null;
    },

    async listTransactions(filters, searchMatches) {
      const filter = buildAdminTransactionFilter(filters, searchMatches);
      const [items, totalCount] = await Promise.all([
        bookingModel.aggregate(
          buildAdminTransactionListPipeline(filters, searchMatches, {
            packageCollectionName: packages.collection.name,
            paymentCollectionName: payments.collection.name,
          }),
        ),
        bookingModel.countDocuments(filter),
      ]);
      return {
        items,
        pagination: buildPagination(totalCount, filters.page, filters.limit),
      };
    },

    async findTransactionDetails(id) {
      const [transaction] = await bookingModel.aggregate(
        buildAdminTransactionDetailsPipeline(id, {
          packageCollectionName: packages.collection.name,
          paymentCollectionName: payments.collection.name,
        }),
      );
      return transaction ?? null;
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

    cancelForCustomer(id, customerId, currentTime = new Date()) {
      return bookingModel.findOneAndUpdate({
        _id: id,
        customerId,
        bookingStatus: { $in: ['pending', 'confirmed'] },
        paymentStatus: { $ne: 'paid' },
        eventDate: { $gt: currentTime },
      }, {
        $set: { bookingStatus: 'cancelled' },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    markPaidIfCompleted(id) {
      return bookingModel.findOneAndUpdate({
        _id: id,
        bookingStatus: 'completed',
        paymentStatus: { $ne: 'paid' },
      }, {
        $set: { paymentStatus: 'paid' },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },
  };
}

export default createBookingRepository();
