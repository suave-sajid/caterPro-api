import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import bookingService from './booking.service.js';

export function createBookingController(service = bookingService) {
  return {
    create: asyncHandler(async (req, res) => {
      const booking = await service.create(req.body, req.authUser.id);
      res.status(201).json(success('Booking request created.', booking));
    }),

    listMine: asyncHandler(async (req, res) => {
      const bookings = await service.listMine(req.validatedQuery, req.authUser.id);
      res.status(200).json(success('Bookings retrieved.', bookings));
    }),

    listUpcomingMine: asyncHandler(async (req, res) => {
      const bookings = await service.listUpcomingMine(
        req.validatedQuery,
        req.authUser.id,
      );
      res.status(200).json(success('Upcoming bookings retrieved.', bookings));
    }),

    getMineById: asyncHandler(async (req, res) => {
      const booking = await service.getMineById(req.params.id, req.authUser.id);
      res.status(200).json(success('Booking retrieved.', booking));
    }),

    cancel: asyncHandler(async (req, res) => {
      const booking = await service.cancel(req.params.id, req.authUser.id);
      res.status(200).json(success('Booking cancelled.', booking));
    }),

    listReceived: asyncHandler(async (req, res) => {
      const bookings = await service.listReceived(req.validatedQuery, req.authUser.id);
      res.status(200).json(success('Received bookings retrieved.', bookings));
    }),

    getReceivedById: asyncHandler(async (req, res) => {
      const booking = await service.getReceivedById(req.params.id, req.authUser.id);
      res.status(200).json(success('Received booking retrieved.', booking));
    }),

    listEvents: asyncHandler(async (req, res) => {
      const events = await service.listEvents(req.validatedQuery, req.authUser.id);
      res.status(200).json(success('Manager events retrieved.', events));
    }),

    getEventById: asyncHandler(async (req, res) => {
      const event = await service.getEventById(req.params.id, req.authUser.id);
      res.status(200).json(success('Manager event retrieved.', event));
    }),

    updateEventProgress: asyncHandler(async (req, res) => {
      const event = await service.updateEventProgress(
        req.params.id,
        req.authUser.id,
        req.body.eventStatus,
      );
      res.status(200).json(success('Event progress updated.', event));
    }),

    confirm: asyncHandler(async (req, res) => {
      const booking = await service.confirm(req.params.id, req.authUser.id);
      res.status(200).json(success('Booking confirmed.', booking));
    }),

    reject: asyncHandler(async (req, res) => {
      const booking = await service.reject(req.params.id, req.authUser.id);
      res.status(200).json(success('Booking rejected.', booking));
    }),

    complete: asyncHandler(async (req, res) => {
      const booking = await service.complete(req.params.id, req.authUser.id);
      res.status(200).json(success('Booking marked as completed.', booking));
    }),

    listAll: asyncHandler(async (req, res) => {
      const bookings = await service.listAdmin(req.validatedQuery);
      res.status(200).json(success('All bookings retrieved.', bookings));
    }),

    getAdminById: asyncHandler(async (req, res) => {
      const booking = await service.getAdminById(req.params.id);
      res.status(200).json(success('Booking retrieved.', booking));
    }),
  };
}

export default createBookingController();
