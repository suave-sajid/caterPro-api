import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import managerService from './manager.service.js';

export function createManagerController(service = managerService) {
  return {
    overview: asyncHandler(async (req, res) => {
      const overview = await service.getOverview(req.authUser.id);
      res.status(200).json(success('Manager overview retrieved.', overview));
    }),

    getProfile: asyncHandler(async (req, res) => {
      const profile = await service.getProfile(req.authUser.id);
      res.status(200).json(success('Manager profile retrieved.', profile));
    }),

    updateProfile: asyncHandler(async (req, res) => {
      const profile = await service.updateProfile(req.authUser.id, req.body);
      res.status(200).json(success('Manager profile updated.', profile));
    }),

    listPayments: asyncHandler(async (req, res) => {
      const payments = await service.listPayments(
        req.validatedQuery,
        req.authUser.id,
      );
      res.status(200).json(success('Manager payments retrieved.', payments));
    }),

    paymentSummary: asyncHandler(async (req, res) => {
      const summary = await service.getPaymentSummary(req.authUser.id);
      res.status(200).json(success('Manager payment summary retrieved.', summary));
    }),

    listPendingPayments: asyncHandler(async (req, res) => {
      const payments = await service.listPendingPayments(
        req.validatedQuery,
        req.authUser.id,
      );
      res.status(200).json(
        success('Pending manager payments retrieved.', payments),
      );
    }),

    getPayment: asyncHandler(async (req, res) => {
      const payment = await service.getPayment(req.params.id, req.authUser.id);
      res.status(200).json(success('Manager payment retrieved.', payment));
    }),
  };
}

export default createManagerController();
