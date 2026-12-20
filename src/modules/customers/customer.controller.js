import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import customerService from './customer.service.js';

export function createCustomerController(service = customerService) {
  return {
    getDashboard: asyncHandler(async (req, res) => {
      const dashboard = await service.getDashboard(req.authUser.id);
      res.status(200).json(success('Customer dashboard retrieved.', dashboard));
    }),

    getDashboardOverview: asyncHandler(async (req, res) => {
      const dashboard = await service.getDashboardOverview(req.authUser.id);
      res.status(200).json(success('Customer dashboard overview retrieved.', dashboard));
    }),

    getProfile: asyncHandler(async (req, res) => {
      const profile = await service.getProfile(req.authUser.id);
      res.status(200).json(success('Customer profile retrieved.', profile));
    }),

    updateProfile: asyncHandler(async (req, res) => {
      const profile = await service.updateProfile(req.authUser.id, req.body);
      res.status(200).json(success('Customer profile updated.', profile));
    }),

    updateProfileImage: asyncHandler(async (req, res) => {
      const profile = await service.updateProfileImage(req.authUser.id, req.body.image);
      res.status(200).json(success('Customer profile image updated.', profile));
    }),
  };
}

export default createCustomerController();
