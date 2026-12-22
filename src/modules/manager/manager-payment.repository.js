import mongoose from 'mongoose';
import Booking from '../bookings/booking.model.js';
import CateringPackage from '../packages/package.model.js';
import Payment from '../payments/payment.model.js';

function assertManagerId(managerId) {
  if (typeof managerId !== 'string' || managerId.length === 0) {
    throw new TypeError('A manager ID is required to build payment queries.');
  }
}

function getRevenueMonthRange(now) {
  const currentMonth = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    1,
  ));
  const monthKeys = Array.from({ length: 12 }, (_, index) => (
    new Date(Date.UTC(
      currentMonth.getUTCFullYear(),
      currentMonth.getUTCMonth() - 11 + index,
      1,
    )).toISOString().slice(0, 7)
  ));

  return {
    monthKeys,
    startDate: new Date(`${monthKeys[0]}-01T00:00:00.000Z`),
    endDate: new Date(Date.UTC(
      currentMonth.getUTCFullYear(),
      currentMonth.getUTCMonth() + 1,
      1,
    )),
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function bookingLookupStage(managerId, bookingCollectionName) {
  return {
    $lookup: {
      from: bookingCollectionName,
      let: { bookingId: '$bookingId', customerId: '$customerId' },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$_id', '$$bookingId'] },
                { $eq: ['$managerId', managerId] },
                { $eq: ['$customerId', '$$customerId'] },
              ],
            },
          },
        },
        {
          $project: {
            _id: 1,
            customerId: 1,
            packageId: 1,
            eventDate: 1,
            eventLocation: 1,
            guestCount: 1,
            totalPrice: 1,
            bookingStatus: 1,
            paymentStatus: 1,
          },
        },
        { $limit: 1 },
      ],
      as: 'booking',
    },
  };
}

function bookingCustomerLookupStage(
  userCollectionName,
  customerIdExpression = '$booking.customerId',
) {
  return {
    $lookup: {
      from: userCollectionName,
      let: { customerId: customerIdExpression },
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
        { $project: { _id: 0, name: 1 } },
        { $limit: 1 },
      ],
      as: 'customer',
    },
  };
}

function bookingPackageLookupStage(
  managerId,
  packageCollectionName,
  packageIdExpression = '$booking.packageId',
) {
  return {
    $lookup: {
      from: packageCollectionName,
      let: { packageId: packageIdExpression },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$_id', '$$packageId'] },
                { $eq: ['$managerId', managerId] },
              ],
            },
          },
        },
        { $project: { _id: 0, name: 1 } },
        { $limit: 1 },
      ],
      as: 'package',
    },
  };
}

function paymentBookingLookupStage(managerId, bookingCollectionName) {
  return [
    bookingLookupStage(managerId, bookingCollectionName),
    { $unwind: '$booking' },
  ];
}

function buildPaymentProjection() {
  return {
    _id: 0,
    paymentId: 1,
    bookingId: 1,
    customerName: 1,
    amount: { $divide: ['$amount', 100] },
    currency: { $toUpper: { $ifNull: ['$currency', 'bdt'] } },
    paymentMethod: { $ifNull: ['$paymentMethod', null] },
    transactionId: { $ifNull: ['$stripePaymentIntentId', null] },
    paymentStatus: '$status',
    paymentDate: 1,
  };
}

export function buildManagerPaymentListPipeline(
  managerId,
  filters,
  {
    bookingCollectionName = Booking.collection.name,
    userCollectionName = 'user',
  } = {},
) {
  assertManagerId(managerId);
  const pipeline = [
    {
      $match: {
        managerId,
        ...(filters.status ? { status: filters.status } : {}),
      },
    },
    ...paymentBookingLookupStage(managerId, bookingCollectionName),
    bookingCustomerLookupStage(userCollectionName, '$customerId'),
    {
      $unwind: {
        path: '$customer',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        paymentId: { $toString: '$_id' },
        bookingId: { $toString: '$bookingId' },
        customerName: { $ifNull: ['$customer.name', 'Unknown customer'] },
        transactionId: { $ifNull: ['$stripePaymentIntentId', null] },
        paymentDate: { $ifNull: ['$paidAt', '$createdAt'] },
      },
    },
  ];

  if (filters.paymentDateFrom || filters.paymentDateTo) {
    const dateFilter = {};
    if (filters.paymentDateFrom) dateFilter.$gte = filters.paymentDateFrom;
    if (filters.paymentDateTo) dateFilter.$lte = filters.paymentDateTo;
    pipeline.push({ $match: { paymentDate: dateFilter } });
  }

  if (filters.search) {
    const search = new RegExp(escapeRegex(filters.search), 'i');
    pipeline.push({
      $match: {
        $or: [
          { customerName: search },
          { paymentId: search },
          { bookingId: search },
          { transactionId: search },
        ],
      },
    });
  }

  pipeline.push({
    $facet: {
      items: [
        { $sort: { paymentDate: -1, _id: -1 } },
        { $skip: (filters.page - 1) * filters.limit },
        { $limit: filters.limit },
        { $project: buildPaymentProjection() },
      ],
      total: [{ $count: 'count' }],
    },
  });
  return pipeline;
}

export function buildManagerPaymentSummaryPipeline(
  managerId,
  {
    bookingCollectionName = Booking.collection.name,
    now = new Date(),
  } = {},
) {
  assertManagerId(managerId);
  const { startDate, endDate } = getRevenueMonthRange(now);
  return [
    {
      $match: {
        managerId,
        status: 'paid',
        refundStatus: { $ne: 'succeeded' },
      },
    },
    ...paymentBookingLookupStage(managerId, bookingCollectionName),
    { $match: { 'booking.bookingStatus': 'completed' } },
    {
      $addFields: {
        paymentDate: { $ifNull: ['$paidAt', '$createdAt'] },
      },
    },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalReceivedPaisa: { $sum: '$amount' },
              totalSuccessfulPayments: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              totalReceivedPaisa: 1,
              totalSuccessfulPayments: 1,
            },
          },
        ],
        monthlyRevenue: [
          { $match: { paymentDate: { $gte: startDate, $lt: endDate } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m',
                  date: '$paymentDate',
                  timezone: 'UTC',
                },
              },
              revenuePaisa: { $sum: '$amount' },
            },
          },
          { $sort: { _id: 1 } },
          {
            $project: {
              _id: 0,
              month: '$_id',
              revenuePaisa: 1,
            },
          },
        ],
      },
    },
  ];
}

function verifiedPaymentLookupStage(paymentCollectionName) {
  return {
    $lookup: {
      from: paymentCollectionName,
      let: { bookingId: '$_id', managerId: '$managerId' },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$bookingId', '$$bookingId'] },
                { $eq: ['$managerId', '$$managerId'] },
                { $eq: ['$status', 'paid'] },
              ],
            },
          },
        },
        { $project: { _id: 1 } },
        { $limit: 1 },
      ],
      as: 'verifiedPayments',
    },
  };
}

function pendingBookingBaseStages(managerId, paymentCollectionName) {
  return [
    {
      $match: {
        managerId,
        bookingStatus: 'completed',
        paymentStatus: 'due',
      },
    },
    verifiedPaymentLookupStage(paymentCollectionName),
    { $match: { 'verifiedPayments.0': { $exists: false } } },
  ];
}

export function buildManagerPendingPaymentSummaryPipeline(
  managerId,
  { paymentCollectionName = Payment.collection.name } = {},
) {
  assertManagerId(managerId);
  return [
    ...pendingBookingBaseStages(managerId, paymentCollectionName),
    {
      $group: {
        _id: null,
        totalPendingPayments: { $sum: 1 },
        totalOutstandingPaisa: {
          $sum: { $round: [{ $multiply: ['$totalPrice', 100] }, 0] },
        },
      },
    },
    {
      $project: {
        _id: 0,
        totalPendingPayments: 1,
        totalOutstandingPaisa: 1,
      },
    },
  ];
}

export function buildManagerPendingPaymentsPipeline(
  managerId,
  pagination,
  {
    paymentCollectionName = Payment.collection.name,
    packageCollectionName = CateringPackage.collection.name,
    userCollectionName = 'user',
  } = {},
) {
  assertManagerId(managerId);
  return [
    ...pendingBookingBaseStages(managerId, paymentCollectionName),
    bookingCustomerLookupStage(userCollectionName, '$customerId'),
    {
      $unwind: {
        path: '$customer',
        preserveNullAndEmptyArrays: true,
      },
    },
    bookingPackageLookupStage(managerId, packageCollectionName, '$packageId'),
    { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        bookingId: { $toString: '$_id' },
        customerName: { $ifNull: ['$customer.name', 'Unknown customer'] },
        eventName: { $ifNull: ['$package.name', 'Removed package'] },
      },
    },
    {
      $facet: {
        items: [
          { $sort: { eventDate: 1, _id: 1 } },
          { $skip: (pagination.page - 1) * pagination.limit },
          { $limit: pagination.limit },
          {
            $project: {
              _id: 0,
              bookingId: 1,
              customerName: 1,
              eventName: 1,
              eventDate: 1,
              totalAmount: { $round: ['$totalPrice', 2] },
              currency: { $literal: 'BDT' },
              paymentStatus: 1,
            },
          },
        ],
        total: [{ $count: 'count' }],
      },
    },
  ];
}

export function buildManagerPaymentDetailsPipeline(
  id,
  managerId,
  {
    bookingCollectionName = Booking.collection.name,
    packageCollectionName = CateringPackage.collection.name,
    userCollectionName = 'user',
  } = {},
) {
  assertManagerId(managerId);
  return [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id),
        managerId,
      },
    },
    ...paymentBookingLookupStage(managerId, bookingCollectionName),
    bookingCustomerLookupStage(userCollectionName),
    {
      $unwind: {
        path: '$customer',
        preserveNullAndEmptyArrays: true,
      },
    },
    bookingPackageLookupStage(managerId, packageCollectionName),
    { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        paymentId: { $toString: '$_id' },
        bookingId: { $toString: '$bookingId' },
        customerName: { $ifNull: ['$customer.name', 'Unknown customer'] },
        transactionId: { $ifNull: ['$stripePaymentIntentId', null] },
        paymentDate: { $ifNull: ['$paidAt', '$createdAt'] },
        eventName: { $ifNull: ['$package.name', 'Removed package'] },
      },
    },
    {
      $project: {
        ...buildPaymentProjection(),
        customer: { name: '$customerName' },
        booking: {
          bookingId: '$bookingId',
          eventName: '$eventName',
          eventDate: '$booking.eventDate',
          eventLocation: '$booking.eventLocation',
          guestCount: '$booking.guestCount',
          totalAmount: { $round: ['$booking.totalPrice', 2] },
          bookingStatus: '$booking.bookingStatus',
          paymentStatus: '$booking.paymentStatus',
        },
      },
    },
  ];
}

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

function toBdtAmount(paisa = 0) {
  return Number((paisa / 100).toFixed(2));
}

export function createManagerPaymentRepository({
  payments = Payment,
  bookings = Booking,
  packages = CateringPackage,
  userCollectionName = 'user',
} = {}) {
  return {
    async listPayments(managerId, filters) {
      const [result = {}] = await payments.aggregate(
        buildManagerPaymentListPipeline(managerId, filters, {
          bookingCollectionName: bookings.collection.name,
          userCollectionName,
        }),
      );
      const totalCount = result.total?.[0]?.count ?? 0;
      return {
        items: result.items ?? [],
        pagination: buildPagination(totalCount, filters.page, filters.limit),
      };
    },

    async summary(managerId, now = new Date()) {
      const { monthKeys } = getRevenueMonthRange(now);
      const [paymentResults, pendingResults] = await Promise.all([
        payments.aggregate(
          buildManagerPaymentSummaryPipeline(managerId, {
            bookingCollectionName: bookings.collection.name,
            now,
          }),
        ),
        bookings.aggregate(
          buildManagerPendingPaymentSummaryPipeline(managerId, {
            paymentCollectionName: payments.collection.name,
          }),
        ),
      ]);
      const paymentSummary = paymentResults[0] ?? {};
      const paid = paymentSummary.summary?.[0] ?? {};
      const pending = pendingResults[0] ?? {};
      const monthlyRevenueByMonth = new Map(
        (paymentSummary.monthlyRevenue ?? []).map(
          ({ month, revenuePaisa }) => [month, revenuePaisa],
        ),
      );

      return {
        totalReceivedRevenue: toBdtAmount(paid.totalReceivedPaisa),
        totalSuccessfulPayments: paid.totalSuccessfulPayments ?? 0,
        totalPendingPayments: pending.totalPendingPayments ?? 0,
        totalOutstandingAmount: toBdtAmount(pending.totalOutstandingPaisa),
        monthlyRevenue: monthKeys.map((month) => ({
          month,
          revenue: toBdtAmount(monthlyRevenueByMonth.get(month)),
        })),
        currency: 'BDT',
      };
    },

    async listPendingPayments(managerId, pagination) {
      const [result = {}] = await bookings.aggregate(
        buildManagerPendingPaymentsPipeline(managerId, pagination, {
          paymentCollectionName: payments.collection.name,
          packageCollectionName: packages.collection.name,
          userCollectionName,
        }),
      );
      const totalCount = result.total?.[0]?.count ?? 0;
      return {
        items: result.items ?? [],
        pagination: buildPagination(totalCount, pagination.page, pagination.limit),
      };
    },

    async findPaymentDetails(id, managerId) {
      const [payment] = await payments.aggregate(
        buildManagerPaymentDetailsPipeline(id, managerId, {
          bookingCollectionName: bookings.collection.name,
          packageCollectionName: packages.collection.name,
          userCollectionName,
        }),
      );
      return payment ?? null;
    },
  };
}

export default createManagerPaymentRepository();
