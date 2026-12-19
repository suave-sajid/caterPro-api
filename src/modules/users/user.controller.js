import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import userService from './user.service.js';

export function createUserController(service = userService) {
  return {
    list: asyncHandler(async (req, res) => {
      const result = await service.list(req.validatedQuery);
      res.status(200).json(success('Users retrieved.', result));
    }),

    getById: asyncHandler(async (req, res) => {
      const user = await service.getById(req.params.id);
      res.status(200).json(success('User retrieved.', user));
    }),

    authorizeManager: asyncHandler(async (req, res) => {
      const user = await service.authorizeManager(req.params.id);
      res.status(200).json(success('Catering manager authorized.', user));
    }),

    updateRole: asyncHandler(async (req, res) => {
      const user = await service.updateRole(req.params.id, req.body.role);
      res.status(200).json(success('User role updated.', user));
    }),

    setManagerActive: asyncHandler(async (req, res) => {
      const user = await service.setManagerActive(req.params.id, req.body.active);
      res.status(200).json(success(
        req.body.active ? 'Manager account activated.' : 'Manager account deactivated.',
        user,
      ));
    }),
  };
}

const controller = createUserController();
export default controller;
