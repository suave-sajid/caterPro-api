import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import packageService from './package.service.js';

export function createPackageController(service = packageService) {
  return {
    create: asyncHandler(async (req, res) => {
      const cateringPackage = await service.create(req.body, req.authUser.id);
      res.status(201).json(success('Package created.', cateringPackage));
    }),

    listPublished: asyncHandler(async (req, res) => {
      const result = await service.listPublished(req.validatedQuery);
      res.status(200).json(success('Packages retrieved.', result));
    }),

    getById: asyncHandler(async (req, res) => {
      const cateringPackage = await service.getById(req.params.id);
      res.status(200).json(success('Package retrieved.', cateringPackage));
    }),

    listMine: asyncHandler(async (req, res) => {
      const result = await service.listMine(req.validatedQuery, req.authUser.id);
      res.status(200).json(success('Packages retrieved.', result));
    }),

    listAll: asyncHandler(async (req, res) => {
      const result = await service.listAll(req.validatedQuery);
      res.status(200).json(success('All packages retrieved.', result));
    }),

    getAdminById: asyncHandler(async (req, res) => {
      const cateringPackage = await service.getAdminById(req.params.id);
      res.status(200).json(success('Package retrieved.', cateringPackage));
    }),

    update: asyncHandler(async (req, res) => {
      const cateringPackage = await service.update(
        req.params.id,
        req.body,
        req.authUser.id,
      );
      res.status(200).json(success('Package updated.', cateringPackage));
    }),

    archive: asyncHandler(async (req, res) => {
      const cateringPackage = await service.archive(req.params.id, req.authUser.id);
      res.status(200).json(success('Package archived.', cateringPackage));
    }),

    adminUpdate: asyncHandler(async (req, res) => {
      const cateringPackage = await service.adminUpdate(req.params.id, req.body);
      res.status(200).json(success('Package updated.', cateringPackage));
    }),

    updateVisibility: asyncHandler(async (req, res) => {
      const cateringPackage = await service.adminUpdate(
        req.params.id,
        { status: req.body.status },
      );
      res.status(200).json(success('Package visibility updated.', cateringPackage));
    }),

    adminArchive: asyncHandler(async (req, res) => {
      const cateringPackage = await service.adminArchive(req.params.id);
      res.status(200).json(success('Package archived.', cateringPackage));
    }),

    addMenuItem: asyncHandler(async (req, res) => {
      const cateringPackage = await service.addMenuItem(
        req.params.id,
        req.body,
        req.authUser.id,
      );
      res.status(201).json(success('Menu item added.', cateringPackage));
    }),

    updateMenuItem: asyncHandler(async (req, res) => {
      const cateringPackage = await service.updateMenuItem(
        req.params.id,
        req.params.menuItemId,
        req.body,
        req.authUser.id,
      );
      res.status(200).json(success('Menu item updated.', cateringPackage));
    }),

    removeMenuItem: asyncHandler(async (req, res) => {
      const cateringPackage = await service.removeMenuItem(
        req.params.id,
        req.params.menuItemId,
        req.authUser.id,
      );
      res.status(200).json(success('Menu item removed.', cateringPackage));
    }),
  };
}

const controller = createPackageController();
export default controller;
