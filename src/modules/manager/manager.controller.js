import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import managerService from './manager.service.js';

export function createManagerController(service = managerService) {
  return {
    overview: asyncHandler(async (req, res) => {
      const overview = await service.getOverview(req.authUser.id);
      res.status(200).json(success('Manager overview retrieved.', overview));
    }),
  };
}

export default createManagerController();
