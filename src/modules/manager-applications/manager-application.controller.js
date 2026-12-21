import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import managerApplicationService from './manager-application.service.js';

export function createManagerApplicationController(service = managerApplicationService) {
  return {
    getMine: asyncHandler(async (req, res) => {
      const application = await service.getMine(req.authUser.id);
      res.status(200).json(success('Manager application retrieved.', application));
    }),

    submit: asyncHandler(async (req, res) => {
      const application = await service.submit(req.authUser.id, req.body);
      res.status(201).json(success('Manager application submitted.', application));
    }),

    listForAdmin: asyncHandler(async (req, res) => {
      const result = await service.listForAdmin(req.validatedQuery);
      res.status(200).json(success('Manager applications retrieved.', result));
    }),

    review: asyncHandler(async (req, res) => {
      const application = await service.review(
        req.params.userId,
        req.body.decision,
        req.authUser.id,
      );
      res.status(200).json(success('Manager application reviewed.', application));
    }),
  };
}

export default createManagerApplicationController();
