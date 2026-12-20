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
  };
}

export default createPaymentController();
