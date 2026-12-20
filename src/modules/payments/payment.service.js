import config from '../../config/env.js';
import getStripeClient from '../../config/stripe.js';
import AppError from '../../utils/AppError.js';
import bookingRepository from '../bookings/booking.repository.js';
import paymentRepository from './payment.repository.js';

function bookingNotFound() {
  return new AppError('Booking not found.', 404, 'BOOKING_NOT_FOUND');
}

function paymentUnavailable() {
  return new AppError(
    'Payment is available only for completed bookings.',
    409,
    'BOOKING_NOT_COMPLETED',
  );
}

function paymentAlreadyCompleted() {
  return new AppError(
    'This booking already has a successful payment.',
    409,
    'PAYMENT_ALREADY_COMPLETED',
  );
}

function checkoutInProgress() {
  return new AppError(
    'A checkout session for this booking is already in progress.',
    409,
    'CHECKOUT_IN_PROGRESS',
  );
}

function stripeApiError() {
  return new AppError(
    'Stripe could not create the checkout session.',
    502,
    'STRIPE_API_ERROR',
  );
}

function bookingAmountInPaisa(totalPrice) {
  const amount = Math.round(Number(totalPrice) * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError(
      'The booking has an invalid payment amount.',
      409,
      'INVALID_BOOKING_AMOUNT',
    );
  }
  return amount;
}

export function createPaymentService({
  bookings = bookingRepository,
  payments = paymentRepository,
  stripeClientFactory = getStripeClient,
  successUrl = config.stripeCheckoutSuccessUrl,
  cancelUrl = config.stripeCheckoutCancelUrl,
} = {}) {
  async function reservePayment(booking, customerId, amount) {
    try {
      return await payments.create({
        bookingId: booking._id,
        customerId,
        managerId: booking.managerId,
        amount,
        currency: 'bdt',
        status: 'pending',
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;

      const pending = await payments.findPendingForBooking(booking._id);
      if (pending) return pending;
      throw checkoutInProgress();
    }
  }

  async function retrieveSession(stripe, stripeSessionId) {
    try {
      return await stripe.checkout.sessions.retrieve(stripeSessionId);
    } catch {
      throw stripeApiError();
    }
  }

  return {
    async createCheckoutSession(bookingId, customerId) {
      const booking = await bookings.findForCustomer(bookingId, customerId);
      if (!booking) throw bookingNotFound();
      if (booking.bookingStatus !== 'completed') throw paymentUnavailable();

      const successfulPayment = await payments.findSuccessfulForBooking(booking._id);
      if (booking.paymentStatus === 'paid' || successfulPayment) {
        throw paymentAlreadyCompleted();
      }

      const amount = bookingAmountInPaisa(booking.totalPrice);
      if (!successUrl || !cancelUrl) {
        throw new AppError(
          'Stripe Checkout redirect URLs are not configured.',
          503,
          'STRIPE_NOT_CONFIGURED',
        );
      }

      const stripe = stripeClientFactory();
      let payment = await payments.findPendingForBooking(booking._id);

      if (payment?.stripeSessionId) {
        const existingSession = await retrieveSession(stripe, payment.stripeSessionId);
        if (existingSession.status === 'open' && existingSession.url) {
          return { checkoutUrl: existingSession.url };
        }
        if (existingSession.status !== 'expired') throw checkoutInProgress();

        const cancelled = await payments.cancelPending(payment._id);
        if (!cancelled) throw checkoutInProgress();
        payment = null;
      }

      if (!payment) {
        payment = await reservePayment(booking, customerId, amount);
      }

      let session;
      try {
        session = await stripe.checkout.sessions.create({
          mode: 'payment',
          line_items: [{
            price_data: {
              currency: 'bdt',
              product_data: {
                name: 'CaterPro booking payment',
              },
              unit_amount: amount,
            },
            quantity: 1,
          }],
          success_url: successUrl,
          cancel_url: cancelUrl,
          client_reference_id: String(booking._id),
          metadata: {
            bookingId: String(booking._id),
            paymentId: String(payment._id),
            customerId,
            managerId: String(booking.managerId),
          },
        }, {
          idempotencyKey: `caterpro-checkout-${payment._id}`,
        });
      } catch {
        throw stripeApiError();
      }

      if (
        typeof session?.id !== 'string'
        || typeof session.url !== 'string'
        || session.url.length === 0
      ) {
        throw stripeApiError();
      }

      const savedPayment = await payments.setStripeSession(payment._id, session.id);
      if (!savedPayment) throw checkoutInProgress();

      return { checkoutUrl: session.url };
    },
  };
}

export default createPaymentService();
