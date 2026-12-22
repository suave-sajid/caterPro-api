import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import adminService from './admin.service.js';

export function createAdminController(service = adminService) {
  return {
    dashboardSummary: asyncHandler(async (_req, res) => {
      const summary = await service.getDashboardSummary();
      res.status(200).json(success('Dashboard summary retrieved.', summary));
    }),

    overview: asyncHandler(async (_req, res) => {
      const overview = await service.getOverview();
      res.status(200).json(success('Admin overview retrieved.', overview));
    }),

    analytics: asyncHandler(async (_req, res) => {
      const analytics = await service.getAnalytics();
      res.status(200).json(success('Platform analytics retrieved.', analytics));
    }),

    listCategories: asyncHandler(async (_req, res) => {
      const categories = await service.listCategories();
      res.status(200).json(success('Categories retrieved.', categories));
    }),

    listTransactions: asyncHandler(async (req, res) => {
      const transactions = await service.listTransactions(req.validatedQuery);
      res.status(200).json(success('Transactions retrieved.', transactions));
    }),

    transactionSummary: asyncHandler(async (_req, res) => {
      const summary = await service.getTransactionSummary();
      res.status(200).json(success('Transaction summary retrieved.', summary));
    }),

    getTransaction: asyncHandler(async (req, res) => {
      const transaction = await service.getTransaction(req.params.id);
      res.status(200).json(success('Transaction retrieved.', transaction));
    }),

    requestRefund: asyncHandler(async (req, res) => {
      const refund = await service.requestRefund(
        req.params.id,
        req.body.reason,
        req.authUser.id,
      );
      res.status(202).json(success('Refund initiated.', refund));
    }),

    listAwaitingPayment: asyncHandler(async (req, res) => {
      const bookings = await service.listAwaitingPayment(req.validatedQuery);
      res.status(200).json(success('Completed bookings awaiting payment retrieved.', bookings));
    }),

    listCustomers: asyncHandler(async (req, res) => {
      const customers = await service.listCustomers(req.validatedQuery);
      res.status(200).json(success('Customers retrieved.', customers));
    }),

    getCustomerDetails: asyncHandler(async (req, res) => {
      const customer = await service.getCustomerDetails(
        req.params.id,
        req.validatedQuery,
      );
      res.status(200).json(success('Customer details retrieved.', customer));
    }),
  };
}

export default createAdminController();
