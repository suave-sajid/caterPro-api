import mongoose from 'mongoose';
import Booking from '../bookings/booking.model.js';
import CateringPackage from '../packages/package.model.js';
import Payment from '../payments/payment.model.js';
import { customerRoles, managerRoles } from '../users/user.repository.js';

function successfulRefundStages(paymentCollectionName = Payment.collection.name) {
  return [
    {
      $lookup: {
        from: paymentCollectionName,
        let: { bookingId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$bookingId', '$$bookingId'] },
                  { $eq: ['$refundStatus', 'succeeded'] },
                ],
              },
            },
          },
          { $project: { _id: 0, refundAmount: 1 } },
        ],
        as: 'successfulRefunds',
      },
    },
    {
      $addFields: {
        refundedAmount: {
          $divide: [{ $sum: '$successfulRefunds.refundAmount' }, 100],
        },
        hasSuccessfulRefund: { $gt: [{ $size: '$successfulRefunds' }, 0] },
      },
    },
  ];
}

function netRevenueExpression() {
  return {
    $max: [{ $subtract: ['$totalPrice', '$refundedAmount'] }, 0],
  };
}

export function buildDashboardBookingPipeline({
  paymentCollectionName = Payment.collection.name,
} = {}) {
  return [{
    $facet: {
      totalBookings: [{ $count: 'count' }],
      completedEvents: [
        { $match: { bookingStatus: 'completed' } },
        { $count: 'count' },
      ],
      verifiedRevenue: [
        ...successfulRefundStages(paymentCollectionName),
        { $match: { bookingStatus: 'completed', paymentStatus: 'paid' } },
        { $group: { _id: null, total: { $sum: netRevenueExpression() } } },
      ],
      completedBookingsAwaitingPayment: [
        { $match: { bookingStatus: 'completed', paymentStatus: 'due' } },
        { $count: 'count' },
      ],
    },
  }];
}

export function buildTransactionSummaryPipeline({
  paymentCollectionName = Payment.collection.name,
} = {}) {
  const verifiedPaymentMatch = {
    bookingStatus: 'completed',
    paymentStatus: 'paid',
  };
  return [{
    $facet: {
      successfulPayments: [
        ...successfulRefundStages(paymentCollectionName),
        { $match: { ...verifiedPaymentMatch, hasSuccessfulRefund: false } },
        { $count: 'count' },
      ],
      verifiedRevenue: [
        ...successfulRefundStages(paymentCollectionName),
        { $match: verifiedPaymentMatch },
        { $group: { _id: null, total: { $sum: netRevenueExpression() } } },
      ],
      pendingPayments: [
        { $match: { bookingStatus: 'completed', paymentStatus: 'due' } },
        { $count: 'count' },
      ],
    },
  }];
}

export function buildRoleCountsPipeline() {
  return [
    { $match: { role: { $in: [...customerRoles, ...managerRoles] } } },
    {
      $group: {
        _id: {
          $cond: [
            { $in: ['$role', customerRoles] },
            'customers',
            'managers',
          ],
        },
        count: { $sum: 1 },
      },
    },
  ];
}

export function buildMonthlyBookingsPipeline() {
  return [
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m',
            date: '$createdAt',
            timezone: 'UTC',
          },
        },
        bookings: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, month: '$_id', bookings: 1 } },
  ];
}

export function buildMonthlyVerifiedRevenuePipeline({
  paymentCollectionName = Payment.collection.name,
} = {}) {
  return [
    ...successfulRefundStages(paymentCollectionName),
    { $match: { bookingStatus: 'completed', paymentStatus: 'paid' } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m',
            date: '$eventDate',
            timezone: 'UTC',
          },
        },
        revenue: { $sum: netRevenueExpression() },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, month: '$_id', revenue: 1 } },
  ];
}

export function buildBookingStatusDistributionPipeline() {
  return [
    { $group: { _id: '$bookingStatus', bookings: { $sum: 1 } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, status: '$_id', bookings: 1 } },
  ];
}

export function buildPopularPackagesPipeline(packageCollectionName = 'cateringpackages') {
  return [
    {
      $group: {
        _id: '$packageId',
        bookings: { $sum: 1 },
        guests: { $sum: '$guestCount' },
      },
    },
    { $sort: { bookings: -1, _id: 1 } },
    { $limit: 10 },
    {
      $lookup: {
        from: packageCollectionName,
        localField: '_id',
        foreignField: '_id',
        as: 'package',
      },
    },
    { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        packageId: '$_id',
        packageName: { $ifNull: ['$package.name', 'Removed package'] },
        bookings: 1,
        guests: 1,
      },
    },
  ];
}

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

function userLookupStage(collectionName, localField, as) {
  return {
    $lookup: {
      from: collectionName,
      let: { linkedUserId: `$${localField}` },
      pipeline: [
        {
          $match: {
            $expr: {
              $or: [
                { $eq: ['$id', '$$linkedUserId'] },
                { $eq: [{ $toString: '$_id' }, '$$linkedUserId'] },
              ],
            },
          },
        },
        { $project: { _id: 0, name: 1 } },
      ],
      as,
    },
  };
}

function bookingDetailsStages(userCollectionName, packageCollectionName) {
  return [
    userLookupStage(userCollectionName, 'customerId', 'customer'),
    {
      $lookup: {
        from: packageCollectionName,
        localField: 'packageId',
        foreignField: '_id',
        as: 'package',
      },
    },
    { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
  ];
}

function bookingDetailsProjection() {
  return {
    $project: {
      _id: 0,
      bookingId: { $toString: '$_id' },
      customerName: {
        $ifNull: [{ $arrayElemAt: ['$customer.name', 0] }, 'Unknown customer'],
      },
      packageName: { $ifNull: ['$package.name', 'Removed package'] },
      eventDate: 1,
      totalAmount: '$totalPrice',
      bookingStatus: 1,
      paymentStatus: 1,
    },
  };
}

export function buildOverviewBookingPipeline({
  now = new Date(),
  userCollectionName = 'user',
  packageCollectionName = 'cateringpackages',
  paymentCollectionName = Payment.collection.name,
} = {}) {
  const { startDate, endDate } = getOverviewMonthRange(now);

  return [{
    $facet: {
      summary: [
        ...successfulRefundStages(paymentCollectionName),
        {
          $group: {
            _id: null,
            totalBookings: { $sum: 1 },
            completedEvents: {
              $sum: { $cond: [{ $eq: ['$bookingStatus', 'completed'] }, 1, 0] },
            },
            totalRevenue: {
              $sum: {
                $cond: [
                  { $eq: ['$paymentStatus', 'paid'] },
                  netRevenueExpression(),
                  0,
                ],
              },
            },
            pendingPaymentCount: {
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
            pendingPaymentAmount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$bookingStatus', 'completed'] },
                      { $eq: ['$paymentStatus', 'due'] },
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
      bookingStatusDistribution: [
        { $group: { _id: '$bookingStatus', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, status: '$_id', count: 1 } },
      ],
      monthlyRevenue: [
        ...successfulRefundStages(paymentCollectionName),
        {
          $match: {
            paymentStatus: 'paid',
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
            revenue: { $sum: netRevenueExpression() },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: '$_id', revenue: 1 } },
      ],
      recentBookings: [
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: 8 },
        ...bookingDetailsStages(userCollectionName, packageCollectionName),
        bookingDetailsProjection(),
      ],
      pendingPaymentBookings: [
        { $match: { bookingStatus: 'completed', paymentStatus: 'due' } },
        { $sort: { updatedAt: -1, _id: -1 } },
        { $limit: 5 },
        ...bookingDetailsStages(userCollectionName, packageCollectionName),
        bookingDetailsProjection(),
      ],
      popularPackages: [
        { $match: { bookingStatus: { $nin: ['cancelled', 'rejected'] } } },
        {
          $group: {
            _id: '$packageId',
            managerId: { $first: '$managerId' },
            totalBookings: { $sum: 1 },
          },
        },
        { $sort: { totalBookings: -1, _id: 1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: packageCollectionName,
            localField: '_id',
            foreignField: '_id',
            as: 'package',
          },
        },
        { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
        userLookupStage(userCollectionName, 'managerId', 'manager'),
        {
          $project: {
            _id: 0,
            packageId: { $toString: '$_id' },
            packageName: { $ifNull: ['$package.name', 'Removed package'] },
            managerName: {
              $ifNull: [{ $arrayElemAt: ['$manager.name', 0] }, 'Unknown manager'],
            },
            image: { $ifNull: [{ $arrayElemAt: ['$package.images', 0] }, null] },
            totalBookings: 1,
          },
        },
      ],
    },
  }];
}

export function createAdminRepository({
  getUserCollection = () => mongoose.connection.db.collection('user'),
  bookings = Booking,
  packages = CateringPackage,
  payments = Payment,
} = {}) {
  return {
    async dashboardSummary() {
      const [bookingResults, userResults, totalPackages] = await Promise.all([
        bookings.aggregate(buildDashboardBookingPipeline({
          paymentCollectionName: payments.collection.name,
        })),
        getUserCollection().aggregate(buildRoleCountsPipeline()).toArray(),
        packages.countDocuments({}),
      ]);
      const bookingCounts = bookingResults[0] ?? {};
      const userCounts = Object.fromEntries(
        userResults.map(({ _id, count }) => [_id, count]),
      );

      return {
        totalCustomers: userCounts.customers ?? 0,
        totalCateringManagers: userCounts.managers ?? 0,
        totalPackages,
        totalBookings: bookingCounts.totalBookings?.[0]?.count ?? 0,
        completedEvents: bookingCounts.completedEvents?.[0]?.count ?? 0,
        totalVerifiedRevenue: bookingCounts.verifiedRevenue?.[0]?.total ?? 0,
        completedBookingsAwaitingPayment:
          bookingCounts.completedBookingsAwaitingPayment?.[0]?.count ?? 0,
      };
    },

    async transactionSummary() {
      const [result = {}] = await bookings.aggregate(buildTransactionSummaryPipeline({
        paymentCollectionName: payments.collection.name,
      }));
      return {
        totalSuccessfulPayments: result.successfulPayments?.[0]?.count ?? 0,
        totalRevenue: result.verifiedRevenue?.[0]?.total ?? 0,
        pendingPayments: result.pendingPayments?.[0]?.count ?? 0,
        failedPayments: null,
      };
    },

    async overview(now = new Date()) {
      const { monthKeys } = getOverviewMonthRange(now);
      const userCollection = getUserCollection();
      const [bookingResults, userResults, totalPackages] = await Promise.all([
        bookings.aggregate(buildOverviewBookingPipeline({
          now,
          userCollectionName: userCollection.collectionName || 'user',
          packageCollectionName: packages.collection.name,
          paymentCollectionName: payments.collection.name,
        })),
        userCollection.aggregate(buildRoleCountsPipeline()).toArray(),
        packages.countDocuments({}),
      ]);
      const result = bookingResults[0] ?? {};
      const summary = result.summary?.[0] ?? {};
      const userCounts = Object.fromEntries(
        userResults.map(({ _id, count }) => [_id, count]),
      );
      const revenueByMonth = new Map(
        (result.monthlyRevenue ?? []).map(({ month, revenue }) => [month, revenue]),
      );
      const pendingPayment = {
        count: summary.pendingPaymentCount ?? 0,
        totalAmount: summary.pendingPaymentAmount ?? 0,
        bookings: result.pendingPaymentBookings ?? [],
      };

      return {
        totalCustomers: userCounts.customers ?? 0,
        totalManagers: userCounts.managers ?? 0,
        totalPackages,
        totalBookings: summary.totalBookings ?? 0,
        completedEvents: summary.completedEvents ?? 0,
        totalRevenue: summary.totalRevenue ?? 0,
        pendingPayments: pendingPayment,
        bookingStatusDistribution: result.bookingStatusDistribution ?? [],
        monthlyRevenue: monthKeys.map((month) => ({
          month,
          revenue: revenueByMonth.get(month) ?? 0,
        })),
        recentBookings: result.recentBookings ?? [],
        popularPackages: result.popularPackages ?? [],
      };
    },

    async analytics() {
      const [monthlyBookings, monthlyVerifiedRevenue, bookingStatusDistribution, popularPackages] =
        await Promise.all([
          bookings.aggregate(buildMonthlyBookingsPipeline()),
          bookings.aggregate(buildMonthlyVerifiedRevenuePipeline({
            paymentCollectionName: payments.collection.name,
          })),
          bookings.aggregate(buildBookingStatusDistributionPipeline()),
          bookings.aggregate(buildPopularPackagesPipeline(packages.collection.name)),
        ]);

      return {
        monthlyBookings,
        monthlyVerifiedRevenue,
        bookingStatusDistribution,
        mostPopularPackages: popularPackages,
      };
    },
  };
}

export default createAdminRepository();
