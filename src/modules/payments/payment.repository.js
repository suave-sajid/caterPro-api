import Payment from './payment.model.js';

export function createPaymentRepository({ paymentModel = Payment } = {}) {
  return {
    findSuccessfulForBooking(bookingId) {
      return paymentModel.findOne({ bookingId, status: 'paid' }).select('_id').lean();
    },

    findPendingForBooking(bookingId) {
      return paymentModel.findOne({ bookingId, status: 'pending' }).lean();
    },

    create(data) {
      return paymentModel.create(data);
    },

    setStripeSession(paymentId, stripeSessionId) {
      return paymentModel.findOneAndUpdate({
        _id: paymentId,
        status: 'pending',
      }, {
        $set: { stripeSessionId },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },

    cancelPending(paymentId) {
      return paymentModel.findOneAndUpdate({
        _id: paymentId,
        status: 'pending',
      }, {
        $set: { status: 'cancelled' },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },
  };
}

export default createPaymentRepository();
