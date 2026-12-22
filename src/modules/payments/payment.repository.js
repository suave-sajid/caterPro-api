import mongoose from 'mongoose';
import Booking from '../bookings/booking.model.js';
import CateringPackage from '../packages/package.model.js';
import Payment from './payment.model.js';

function assertCustomerId(customerId) {
  if (typeof customerId !== 'string' || customerId.length === 0) {
    throw new TypeError('A customer ID is required to build payment queries.');
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function bookingLookupStage(bookingCollectionName) {
  return {
    $lookup: {
      from: bookingCollectionName,
      let: {
        bookingId: '$bookingId',
        customerId: '$customerId',
        managerId: '$managerId',
      },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$_id', '$$bookingId'] },
                { $eq: ['$customerId', '$$customerId'] },
                { $eq: ['$managerId', '$$managerId'] },
              ],
            },
          },
        },
        {
          $project: {
            _id: 1,
            customerId: 1,
            managerId: 1,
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

function packageLookupStage(packageCollectionName) {
  return {
    $lookup: {
      from: packageCollectionName,
      let: {
        packageId: '$booking.packageId',
        managerId: '$managerId',
      },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$_id', '$$packageId'] },
                { $eq: ['$managerId', '$$managerId'] },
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

function paymentRelationsPipeline(bookingCollectionName, packageCollectionName) {
  return [
    bookingLookupStage(bookingCollectionName),
    { $unwind: '$booking' },
    packageLookupStage(packageCollectionName),
    {
      $unwind: {
        path: '$package',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        paymentId: { $toString: '$_id' },
        bookingId: { $toString: '$bookingId' },
        transactionId: { $ifNull: ['$stripePaymentIntentId', null] },
        paymentDate: { $ifNull: ['$paidAt', '$createdAt'] },
        packageName: { $ifNull: ['$package.name', 'Removed package'] },
      },
    },
  ];
}

function paymentProjection() {
  return {
    _id: 0,
    paymentId: 1,
    bookingId: 1,
    amount: { $divide: ['$amount', 100] },
    currency: { $toUpper: { $ifNull: ['$currency', 'bdt'] } },
    paymentMethod: { $ifNull: ['$paymentMethod', null] },
    transactionId: 1,
    paymentStatus: '$status',
    paymentDate: 1,
    booking: {
      packageName: '$packageName',
      eventDate: '$booking.eventDate',
      eventLocation: '$booking.eventLocation',
      guestCount: '$booking.guestCount',
      totalAmount: { $round: ['$booking.totalPrice', 2] },
      bookingStatus: '$booking.bookingStatus',
      paymentStatus: '$booking.paymentStatus',
    },
  };
}

export function buildCustomerPaymentListPipeline(
  customerId,
  filters,
  {
    bookingCollectionName = Booking.collection.name,
    packageCollectionName = CateringPackage.collection.name,
  } = {},
) {
  assertCustomerId(customerId);
  const pipeline = [
    {
      $match: {
        customerId,
        ...(filters.status ? { status: filters.status } : {}),
      },
    },
    ...paymentRelationsPipeline(bookingCollectionName, packageCollectionName),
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
          { paymentId: search },
          { bookingId: search },
          { transactionId: search },
          { packageName: search },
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
        { $project: paymentProjection() },
      ],
      total: [{ $count: 'count' }],
    },
  });
  return pipeline;
}

export function buildCustomerPaymentDetailsPipeline(
  id,
  customerId,
  {
    bookingCollectionName = Booking.collection.name,
    packageCollectionName = CateringPackage.collection.name,
  } = {},
) {
  assertCustomerId(customerId);
  return [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id),
        customerId,
      },
    },
    ...paymentRelationsPipeline(bookingCollectionName, packageCollectionName),
    { $project: paymentProjection() },
  ];
}

export function buildLatestCustomerBookingPaymentPipeline(
  bookingId,
  customerId,
  {
    bookingCollectionName = Booking.collection.name,
    packageCollectionName = CateringPackage.collection.name,
  } = {},
) {
  assertCustomerId(customerId);
  return [
    { $match: { bookingId, customerId } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 1 },
    ...paymentRelationsPipeline(bookingCollectionName, packageCollectionName),
    { $project: paymentProjection() },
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

export function createPaymentRepository({
  paymentModel = Payment,
  bookingModel = Booking,
  packageModel = CateringPackage,
} = {}) {
  return {
    findSuccessfulForBooking(bookingId) {
      return paymentModel.findOne({ bookingId, status: 'paid' }).select('_id').lean();
    },

    findPendingForBooking(bookingId) {
      return paymentModel.findOne({ bookingId, status: 'pending' }).lean();
    },

    findByStripeSessionId(stripeSessionId) {
      return paymentModel.findOne({ stripeSessionId }).lean();
    },

    findById(id) {
      return paymentModel.findById(id).lean();
    },

    claimRefund(payment, { reason, adminId, requestId, requestedAt }) {
      return paymentModel.findOneAndUpdate({
        _id: payment._id,
        status: 'paid',
        stripePaymentIntentId: payment.stripePaymentIntentId,
        amount: payment.amount,
        refundStatus: { $nin: ['pending', 'succeeded'] },
        $or: [
          { refundStatus: { $ne: 'failed' } },
          { stripeRefundId: { $type: 'string' } },
        ],
      }, {
        $set: {
          refundAmount: payment.amount,
          refundReason: reason,
          refundStatus: 'pending',
          refundRequestedBy: adminId,
          refundRequestedAt: requestedAt,
          refundRequestId: requestId,
        },
        $unset: {
          stripeRefundId: 1,
          refundedAt: 1,
        },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    saveStripeRefundId(paymentId, requestId, stripeRefundId) {
      return paymentModel.findOneAndUpdate({
        _id: paymentId,
        refundRequestId: requestId,
        refundStatus: 'pending',
      }, {
        $set: { stripeRefundId },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    markRefundRequestFailed(paymentId, requestId) {
      return paymentModel.findOneAndUpdate({
        _id: paymentId,
        refundRequestId: requestId,
        refundStatus: 'pending',
      }, {
        $set: { refundStatus: 'failed' },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    async findRefundForWebhook({ stripeRefundId, paymentId, requestId }) {
      if (stripeRefundId) {
        const payment = await paymentModel.findOne({ stripeRefundId }).lean();
        if (payment) return payment;
      }
      if (
        typeof paymentId === 'string'
        && /^[a-f\d]{24}$/i.test(paymentId)
        && typeof requestId === 'string'
      ) {
        return paymentModel.findOne({
          _id: paymentId,
          refundRequestId: requestId,
        }).lean();
      }
      return null;
    },

    applyRefundWebhook({
      paymentId,
      requestId,
      stripeRefundId,
      paymentIntentId,
      status,
      refundedAt,
    }) {
      const filter = {
        _id: paymentId,
        stripePaymentIntentId: paymentIntentId,
        refundRequestId: requestId,
        refundStatus: { $ne: 'succeeded' },
      };
      if (status === 'pending') filter.refundStatus = 'pending';
      return paymentModel.findOneAndUpdate(filter, {
        $set: {
          stripeRefundId,
          refundStatus: status,
          ...(status === 'succeeded'
            ? { status: 'refunded', refundedAt }
            : {}),
        },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    create(data) {
      return paymentModel.create(data);
    },

    setStripeSession(paymentId, stripeSessionId) {
      return paymentModel.findOneAndUpdate({
        _id: paymentId,
        status: 'pending',
      }, {
        $set: { stripeSessionId },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    markPaidForSession(stripeSessionId, paidAt, stripePaymentIntentId, paymentMethod) {
      return paymentModel.findOneAndUpdate({
        stripeSessionId,
        status: { $in: ['pending', 'failed', 'cancelled'] },
      }, {
        $set: {
          status: 'paid',
          paidAt,
          ...(stripePaymentIntentId ? { stripePaymentIntentId } : {}),
          ...(paymentMethod ? { paymentMethod } : {}),
        },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    updatePendingStatusForSession(stripeSessionId, status) {
      return paymentModel.findOneAndUpdate({
        stripeSessionId,
        status: 'pending',
      }, {
        $set: { status },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    cancelPending(paymentId) {
      return paymentModel.findOneAndUpdate({
        _id: paymentId,
        status: 'pending',
      }, {
        $set: { status: 'cancelled' },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    async listForCustomer(customerId, filters) {
      const [result = {}] = await paymentModel.aggregate(
        buildCustomerPaymentListPipeline(customerId, filters, {
          bookingCollectionName: bookingModel.collection.name,
          packageCollectionName: packageModel.collection.name,
        }),
      );
      const totalCount = result.total?.[0]?.count ?? 0;
      return {
        items: result.items ?? [],
        pagination: buildPagination(totalCount, filters.page, filters.limit),
      };
    },

    async findForCustomer(id, customerId) {
      const [payment] = await paymentModel.aggregate(
        buildCustomerPaymentDetailsPipeline(id, customerId, {
          bookingCollectionName: bookingModel.collection.name,
          packageCollectionName: packageModel.collection.name,
        }),
      );
      return payment ?? null;
    },

    async findLatestForBooking(bookingId, customerId) {
      const [payment] = await paymentModel.aggregate(
        buildLatestCustomerBookingPaymentPipeline(bookingId, customerId, {
          bookingCollectionName: bookingModel.collection.name,
          packageCollectionName: packageModel.collection.name,
        }),
      );
      return payment ?? null;
    },
  };
}

export default createPaymentRepository();
