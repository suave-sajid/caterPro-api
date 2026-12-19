import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import userService from './user.service.js';

export function createUserController(service = userService) {
  return {
    list: asyncHandler(async (req, res) => {
      const result = await service.list(req.validatedQuery);
      res.status(200).json(success('Users retrieved.', result));
    }),
  };
}

const controller = createUserController();
export default controller;
