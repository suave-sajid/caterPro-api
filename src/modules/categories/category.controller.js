import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import categoryService from './category.service.js';

export function createCategoryController(service = categoryService) {
  return {
    create: asyncHandler(async (req, res) => {
      const category = await service.create(req.body);
      res.status(201).json(success('Category created.', category));
    }),

    list: asyncHandler(async (req, res) => {
      const categories = await service.listActive();
      res.status(200).json(success('Categories retrieved.', categories));
    }),

    getById: asyncHandler(async (req, res) => {
      const category = await service.getActiveById(req.params.id);
      res.status(200).json(success('Category retrieved.', category));
    }),

    update: asyncHandler(async (req, res) => {
      const category = await service.update(req.params.id, req.body);
      res.status(200).json(success('Category updated.', category));
    }),

    setActive: asyncHandler(async (req, res) => {
      const category = await service.setActive(req.params.id, req.body.isActive);
      res.status(200).json(success('Category status updated.', category));
    }),

    delete: asyncHandler(async (req, res) => {
      await service.delete(req.params.id);
      res.status(200).json(success('Category deleted.'));
    }),
  };
}

const controller = createCategoryController();
export default controller;
