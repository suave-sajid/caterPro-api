import Booking from '../bookings/booking.model.js';
import CateringPackage from '../packages/package.model.js';
import managerPaymentRepository from './manager-payment.repository.js';

function userLookupStage(userCollectionName) {
  return {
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
        { $project: { _id: 0, name: 1 } },
        { $limit: 1 },
      ],
      as: 'customer',
    },
  };
}

function managerPackageLookupStage(
  packageCollectionName,
  managerId,
  packageIdExpression = '$packageId',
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
        { $project: { _id: 1, name: 1 } },
        { $limit: 1 },
      ],
      as: 'package',
    },
  };
}

export function buildManagerOverviewPipeline(
  managerId,
  {
    now = new Date(),
    userCollectionName = 'user',
    packageCollectionName = CateringPackage.collection.name,
  } = {},
) {
  if (typeof managerId !== 'string' || managerId.length === 0) {
    throw new TypeError('A manager ID is required to build the overview pipeline.');
  }

  return [
    { $match: { managerId } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalBookingRequests: { $sum: 1 },
              confirmedBookings: {
                $sum: {
                  $cond: [{ $eq: ['$bookingStatus', 'confirmed'] }, 1, 0],
                },
              },
              completedEvents: {
                $sum: {
                  $cond: [{ $eq: ['$bookingStatus', 'completed'] }, 1, 0],
                },
              },
            },
          },
          { $project: { _id: 0 } },
        ],
        bookingStatusDistribution: [
          { $group: { _id: '$bookingStatus', count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, status: '$_id', count: 1 } },
        ],
        mostPopularPackages: [
          { $match: { bookingStatus: { $nin: ['cancelled', 'rejected'] } } },
          {
            $group: {
              _id: '$packageId',
              bookingCount: { $sum: 1 },
              guestCount: { $sum: '$guestCount' },
            },
          },
          { $sort: { bookingCount: -1, _id: 1 } },
          { $limit: 5 },
          managerPackageLookupStage(packageCollectionName, managerId, '$_id'),
          { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              packageId: { $toString: '$_id' },
              packageName: { $ifNull: ['$package.name', 'Removed package'] },
              bookingCount: 1,
              guestCount: 1,
            },
          },
        ],
        recentBookingRequests: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 8 },
          userLookupStage(userCollectionName),
          managerPackageLookupStage(packageCollectionName, managerId),
          { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              bookingId: { $toString: '$_id' },
              customerName: {
                $ifNull: [
                  { $arrayElemAt: ['$customer.name', 0] },
                  'Unknown customer',
                ],
              },
              packageName: { $ifNull: ['$package.name', 'Removed package'] },
              eventDate: 1,
              guestCount: 1,
              totalAmount: '$totalPrice',
              bookingStatus: 1,
            },
          },
        ],
        upcomingEvents: [
          { $match: { bookingStatus: 'confirmed', eventDate: { $gte: now } } },
          { $sort: { eventDate: 1, _id: 1 } },
          { $limit: 8 },
          managerPackageLookupStage(packageCollectionName, managerId),
          { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              bookingId: { $toString: '$_id' },
              packageName: { $ifNull: ['$package.name', 'Removed package'] },
              eventDate: 1,
              location: '$eventLocation',
              guestCount: 1,
              eventStatus: { $ifNull: ['$eventStatus', '$bookingStatus'] },
            },
          },
        ],
      },
    },
  ];
}

export function createManagerRepository({
  bookings = Booking,
  packages = CateringPackage,
  payments = managerPaymentRepository,
} = {}) {
  return {
    async overview(managerId, now = new Date()) {
      const pipeline = buildManagerOverviewPipeline(managerId, {
        now,
        packageCollectionName: packages.collection.name,
      });
      const [bookingResults, totalCateringPackages, paymentSummary] = await Promise.all([
        bookings.aggregate(pipeline),
        packages.countDocuments({ managerId }),
        payments.summary(managerId, now),
      ]);
      const result = bookingResults[0] ?? {};
      const summary = result.summary?.[0] ?? {};

      return {
        totalCateringPackages,
        totalBookingRequests: summary.totalBookingRequests ?? 0,
        confirmedBookings: summary.confirmedBookings ?? 0,
        completedEvents: summary.completedEvents ?? 0,
        totalRevenueReceived: paymentSummary.totalReceivedRevenue,
        successfulTransactions: paymentSummary.totalSuccessfulPayments,
        completedEventsAwaitingPayment: paymentSummary.totalPendingPayments,
        monthlyRevenue: paymentSummary.monthlyRevenue,
        bookingStatusDistribution: result.bookingStatusDistribution ?? [],
        mostPopularPackages: result.mostPopularPackages ?? [],
        recentBookingRequests: result.recentBookingRequests ?? [],
        upcomingEvents: result.upcomingEvents ?? [],
      };
    },
  };
}

export default createManagerRepository();
