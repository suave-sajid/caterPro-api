import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import paymentService from './payment.service.js';

export function createPaymentController(service = paymentService) {
  return {
    createCheckoutSession: asyncHandler(async (req, res) => {
      const checkout = await service.createCheckoutSession(
        req.body.bookingId,
        req.authUser.id,
      );
      res.status(201).json(success('Checkout session created.', checkout));
    }),

    listCustomerPayments: asyncHandler(async (req, res) => {
      const payments = await service.listCustomerPayments(
        req.validatedQuery,
        req.authUser.id,
      );
      res.status(200).json(success('Customer payments retrieved.', payments));
    }),

    getCustomerPayment: asyncHandler(async (req, res) => {
      const payment = await service.getCustomerPayment(
        req.params.id,
        req.authUser.id,
      );
      res.status(200).json(success('Customer payment retrieved.', payment));
    }),

    getBookingPaymentStatus: asyncHandler(async (req, res) => {
      const paymentStatus = await service.getBookingPaymentStatus(
        req.params.id,
        req.authUser.id,
      );
      res.status(200).json(success('Booking payment status retrieved.', paymentStatus));
    }),

    handleWebhook: asyncHandler(async (req, res) => {
      await service.handleWebhook(req.body, req.get('stripe-signature'));
      res.status(200).json({ received: true });
    }),
  };
}

export default createPaymentController();
