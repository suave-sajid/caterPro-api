import mongoose from 'mongoose';
import Booking from '../bookings/booking.model.js';
import CateringPackage from '../packages/package.model.js';
import { customerRoles, managerRoles } from '../users/user.repository.js';

export function buildDashboardBookingPipeline() {
  return [{
    $facet: {
      totalBookings: [{ $count: 'count' }],
      completedEvents: [
        { $match: { bookingStatus: 'completed' } },
        { $count: 'count' },
      ],
      verifiedRevenue: [
        { $match: { bookingStatus: 'completed', paymentStatus: 'paid' } },
        { $group: { _id: null, total: { $sum: '$totalPrice' } } },
      ],
      completedBookingsAwaitingPayment: [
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

export function buildMonthlyVerifiedRevenuePipeline() {
  return [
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
        revenue: { $sum: '$totalPrice' },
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

export function createAdminRepository({
  getUserCollection = () => mongoose.connection.db.collection('user'),
  bookings = Booking,
  packages = CateringPackage,
} = {}) {
  return {
    async dashboardSummary() {
      const [bookingResults, userResults, totalPackages] = await Promise.all([
        bookings.aggregate(buildDashboardBookingPipeline()),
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

    async analytics() {
      const [monthlyBookings, monthlyVerifiedRevenue, bookingStatusDistribution, popularPackages] =
        await Promise.all([
          bookings.aggregate(buildMonthlyBookingsPipeline()),
          bookings.aggregate(buildMonthlyVerifiedRevenuePipeline()),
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
