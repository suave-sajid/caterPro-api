import Booking from '../bookings/booking.model.js';
import CateringPackage from '../packages/package.model.js';

function getOverviewMonthRange(now) {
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

  const { startDate, endDate } = getOverviewMonthRange(now);
  const verifiedPaymentMatch = {
    bookingStatus: 'completed',
    paymentStatus: 'paid',
  };
  const completedAndPaid = {
    $and: [
      { $eq: ['$bookingStatus', 'completed'] },
      { $eq: ['$paymentStatus', 'paid'] },
    ],
  };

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
              totalRevenueReceived: {
                $sum: { $cond: [completedAndPaid, '$totalPrice', 0] },
              },
              successfulTransactions: {
                $sum: { $cond: [completedAndPaid, 1, 0] },
              },
              completedEventsAwaitingPayment: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ['$bookingStatus', 'completed'] },
                        { $eq: ['$paymentStatus', 'due'] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
          { $project: { _id: 0 } },
        ],
        monthlyRevenue: [
          {
            $match: {
              ...verifiedPaymentMatch,
              eventDate: { $gte: startDate, $lt: endDate },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m',
                  date: '$eventDate',
                  timezone: 'UTC',
                },
              },
              revenue: { $sum: '$totalPrice' },
            },
          },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, month: '$_id', revenue: 1 } },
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
} = {}) {
  return {
    async overview(managerId, now = new Date()) {
      const { monthKeys } = getOverviewMonthRange(now);
      const pipeline = buildManagerOverviewPipeline(managerId, {
        now,
        packageCollectionName: packages.collection.name,
      });
      const [bookingResults, totalCateringPackages] = await Promise.all([
        bookings.aggregate(pipeline),
        packages.countDocuments({ managerId }),
      ]);
      const result = bookingResults[0] ?? {};
      const summary = result.summary?.[0] ?? {};
      const revenueByMonth = new Map(
        (result.monthlyRevenue ?? []).map(({ month, revenue }) => [month, revenue]),
      );

      return {
        totalCateringPackages,
        totalBookingRequests: summary.totalBookingRequests ?? 0,
        confirmedBookings: summary.confirmedBookings ?? 0,
        completedEvents: summary.completedEvents ?? 0,
        totalRevenueReceived: summary.totalRevenueReceived ?? 0,
        successfulTransactions: summary.successfulTransactions ?? 0,
        completedEventsAwaitingPayment:
          summary.completedEventsAwaitingPayment ?? 0,
        monthlyRevenue: monthKeys.map((month) => ({
          month,
          revenue: revenueByMonth.get(month) ?? 0,
        })),
        bookingStatusDistribution: result.bookingStatusDistribution ?? [],
        mostPopularPackages: result.mostPopularPackages ?? [],
        recentBookingRequests: result.recentBookingRequests ?? [],
        upcomingEvents: result.upcomingEvents ?? [],
      };
    },
  };
}

export default createManagerRepository();
