import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import bookingIssueService from './booking-issue.service.js';

export function createBookingIssueController(service = bookingIssueService) {
  return {
    create: asyncHandler(async (req, res) => {
      const issue = await service.create(req.body, req.authUser.id);
      res.status(201).json(success('Booking issue submitted.', issue));
    }),

    listMine: asyncHandler(async (req, res) => {
      const issues = await service.listMine(req.validatedQuery, req.authUser.id);
      res.status(200).json(success('Your booking issues retrieved.', issues));
    }),

    getMineById: asyncHandler(async (req, res) => {
      const issue = await service.getMineById(req.params.id, req.authUser.id);
      res.status(200).json(success('Booking issue retrieved.', issue));
    }),

    listForAdmin: asyncHandler(async (req, res) => {
      const issues = await service.listForAdmin(req.validatedQuery);
      res.status(200).json(success('Booking issues retrieved.', issues));
    }),

    summary: asyncHandler(async (_req, res) => {
      const summary = await service.getSummary();
      res.status(200).json(success('Booking issue summary retrieved.', summary));
    }),

    getForAdmin: asyncHandler(async (req, res) => {
      const issue = await service.getForAdmin(req.params.id);
      res.status(200).json(success('Booking issue retrieved.', issue));
    }),

    updateStatus: asyncHandler(async (req, res) => {
      const issue = await service.updateStatus(
        req.params.id,
        req.body,
        req.authUser.id,
      );
      res.status(200).json(success('Booking issue status updated.', issue));
    }),

    updateNotes: asyncHandler(async (req, res) => {
      const issue = await service.updateNotes(
        req.params.id,
        req.body.adminNotes,
      );
      res.status(200).json(success('Booking issue notes updated.', issue));
    }),
  };
}

export default createBookingIssueController();
