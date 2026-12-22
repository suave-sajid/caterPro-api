import { randomUUID } from 'node:crypto';
import config from '../../config/env.js';
import getStripeClient from '../../config/stripe.js';
import AppError from '../../utils/AppError.js';
import bookingRepository from '../bookings/booking.repository.js';
import notificationService, {
  notifyWithoutBlocking,
} from '../notifications/notification.service.js';
import paymentRepository from './payment.repository.js';

const successfulWebhookEvents = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
]);
const failedWebhookEventStatuses = new Map([
  ['checkout.session.async_payment_failed', 'failed'],
  ['checkout.session.expired', 'cancelled'],
]);
const refundWebhookEvents = new Set([
  'refund.created',
  'refund.updated',
  'refund.failed',
]);

function bookingNotFound() {
  return new AppError('Booking not found.', 404, 'BOOKING_NOT_FOUND');
}

function paymentUnavailable() {
  return new AppError(
    'Payment is available only for completed bookings with payment due.',
    409,
    'BOOKING_NOT_COMPLETED',
  );
}

function bookingCancelled() {
  return new AppError(
    'Payment is not available for cancelled bookings.',
    409,
    'BOOKING_CANCELLED',
  );
}

function bookingPaymentNotDue() {
  return new AppError(
    'Payment is not due for this booking.',
    409,
    'BOOKING_PAYMENT_NOT_DUE',
  );
}

function paymentAlreadyCompleted() {
  return new AppError(
    'This booking already has a successful payment.',
    409,
    'PAYMENT_ALREADY_COMPLETED',
  );
}

function paymentNotFound() {
  return new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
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

function invalidWebhookSignature() {
  return new AppError(
    'Stripe webhook signature is invalid.',
    400,
    'INVALID_STRIPE_SIGNATURE',
  );
}

function invalidWebhookSession() {
  return new AppError(
    'Stripe Checkout Session does not match a recorded payment.',
    400,
    'PAYMENT_SESSION_MISMATCH',
  );
}

function webhookConfigurationError() {
  return new AppError(
    'Stripe webhook signing secret is not configured.',
    503,
    'STRIPE_WEBHOOK_NOT_CONFIGURED',
  );
}

function refundNotFound() {
  return new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
}

function refundNotEligible() {
  return new AppError(
    'Only successfully paid payments with a recorded Stripe PaymentIntent can be refunded.',
    409,
    'REFUND_NOT_ELIGIBLE',
  );
}

function refundAlreadyPending() {
  return new AppError(
    'A refund is already pending for this payment.',
    409,
    'REFUND_ALREADY_PENDING',
  );
}

function refundAlreadyCompleted() {
  return new AppError(
    'This payment has already been refunded.',
    409,
    'REFUND_ALREADY_COMPLETED',
  );
}

function refundNeedsReview() {
  return new AppError(
    'Stripe could not confirm the previous refund request. Review its status in Stripe before attempting another refund.',
    409,
    'REFUND_REVIEW_REQUIRED',
  );
}

function stripeRefundApiError() {
  return new AppError(
    'Stripe could not create the refund. Please review the refund status before retrying.',
    502,
    'STRIPE_REFUND_API_ERROR',
  );
}

function verifyWebhookSession(payment, booking, session) {
  let bookingAmount;
  try {
    bookingAmount = bookingAmountInPaisa(booking.totalPrice);
  } catch {
    throw invalidWebhookSession();
  }

  const bookingId = String(payment.bookingId);
  const currency = String(session.currency || '').toLowerCase();
  if (
    String(session.id) !== payment.stripeSessionId
    || String(booking._id) !== bookingId
    || String(payment.customerId) !== String(booking.customerId)
    || String(payment.managerId) !== String(booking.managerId)
    || booking.bookingStatus !== 'completed'
    || session.client_reference_id !== bookingId
    || session.metadata?.bookingId !== bookingId
    || session.metadata?.paymentId !== String(payment._id)
    || session.metadata?.customerId !== String(payment.customerId)
    || session.metadata?.managerId !== String(payment.managerId)
    || currency !== payment.currency
    || currency !== 'bdt'
    || !Number.isSafeInteger(session.amount_total)
    || session.amount_total !== payment.amount
    || bookingAmount !== payment.amount
  ) {
    throw invalidWebhookSession();
  }
}

export function createPaymentService({
  bookings = bookingRepository,
  payments = paymentRepository,
  notifications = notificationService,
  logger = console,
  stripeClientFactory = getStripeClient,
  successUrl = config.stripeCheckoutSuccessUrl,
  cancelUrl = config.stripeCheckoutCancelUrl,
  webhookSecret = config.stripeWebhookSecret,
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

  async function retrievePaymentMethod(stripe, paymentIntentId) {
    try {
      const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, {
        expand: ['payment_method'],
      });
      const paymentMethod = paymentIntent?.payment_method;
      return paymentMethod && typeof paymentMethod === 'object'
        && typeof paymentMethod.type === 'string'
        ? paymentMethod.type
        : null;
    } catch {
      throw stripeApiError();
    }
  }

  async function handleRefundWebhook(event) {
    const refund = event.data?.object;
    if (
      typeof refund?.id !== 'string'
      || !Number.isSafeInteger(event.created)
    ) {
      throw new AppError(
        'Stripe refund event is invalid.',
        400,
        'INVALID_STRIPE_REFUND_EVENT',
      );
    }

    const paymentIntentId = typeof refund.payment_intent === 'string'
      ? refund.payment_intent
      : refund.payment_intent?.id;
    const requestId = refund.metadata?.refundRequestId;
    const paymentId = refund.metadata?.paymentId;
    const payment = await payments.findRefundForWebhook({
      stripeRefundId: refund.id,
      paymentId,
      requestId,
    });
    if (
      !payment
      || !paymentIntentId
      || payment.stripePaymentIntentId !== paymentIntentId
      || !Number.isSafeInteger(refund.amount)
      || refund.amount !== payment.amount
      || String(refund.currency || '').toLowerCase() !== payment.currency
      || !payment.refundRequestId
      || payment.refundRequestId !== requestId
    ) {
      return { received: true, processed: false };
    }

    const status = event.type === 'refund.failed'
      || ['failed', 'canceled'].includes(refund.status)
      ? 'failed'
      : refund.status === 'succeeded'
        ? 'succeeded'
        : ['pending', 'requires_action'].includes(refund.status)
          ? 'pending'
          : null;
    if (!status) return { received: true, processed: false };

    if (
      payment.refundStatus === 'succeeded'
      || (status === 'pending' && payment.refundStatus !== 'pending')
      || (
        payment.refundStatus === status
        && payment.stripeRefundId === refund.id
      )
    ) {
      return { received: true, processed: false };
    }

    const updatedPayment = await payments.applyRefundWebhook({
      paymentId: payment._id,
      requestId,
      stripeRefundId: refund.id,
      paymentIntentId,
      status,
      refundedAt: new Date(event.created * 1000),
    });
    if (!updatedPayment) return { received: true, processed: false };

    if (status === 'succeeded') {
      await notifyWithoutBlocking(
        (value) => notifications.notifyRefundCompleted(value),
        updatedPayment,
        logger,
      );
    } else if (status === 'failed') {
      await notifyWithoutBlocking(
        (value) => notifications.notifyRefundFailed(value),
        updatedPayment,
        logger,
      );
    }

    return { received: true, processed: true };
  }

  function requireCustomerId(customerId) {
    if (typeof customerId !== 'string' || customerId.length === 0) {
      throw new AppError('Authentication is required.', 401, 'UNAUTHENTICATED');
    }
  }

  return {
    async requestRefund(paymentId, reason, adminId) {
      if (typeof adminId !== 'string' || adminId.length === 0) {
        throw new AppError('Authentication is required.', 401, 'UNAUTHENTICATED');
      }

      const payment = await payments.findById(paymentId);
      if (!payment) throw refundNotFound();
      if (
        payment.status !== 'paid'
        || typeof payment.stripePaymentIntentId !== 'string'
        || payment.stripePaymentIntentId.length === 0
      ) {
        throw refundNotEligible();
      }
      if (payment.refundStatus === 'pending') throw refundAlreadyPending();
      if (payment.refundStatus === 'succeeded' || payment.status === 'refunded') {
        throw refundAlreadyCompleted();
      }
      if (payment.refundStatus === 'failed' && !payment.stripeRefundId) {
        throw refundNeedsReview();
      }

      const requestId = randomUUID();
      const claimedPayment = await payments.claimRefund(payment, {
        reason,
        adminId,
        requestId,
        requestedAt: new Date(),
      });
      if (!claimedPayment) {
        const latestPayment = await payments.findById(paymentId);
        if (latestPayment?.refundStatus === 'pending') throw refundAlreadyPending();
        if (
          latestPayment?.refundStatus === 'succeeded'
          || latestPayment?.status === 'refunded'
        ) {
          throw refundAlreadyCompleted();
        }
        if (latestPayment?.refundStatus === 'failed' && !latestPayment.stripeRefundId) {
          throw refundNeedsReview();
        }
        throw refundNotEligible();
      }

      await notifyWithoutBlocking(
        (value) => notifications.notifyRefundInitiated(value),
        claimedPayment,
        logger,
      );

      let refund;
      try {
        const stripe = stripeClientFactory();
        refund = await stripe.refunds.create({
          payment_intent: claimedPayment.stripePaymentIntentId,
          reason,
          metadata: {
            paymentId: String(claimedPayment._id),
            refundRequestId: requestId,
          },
        }, {
          idempotencyKey: `caterpro-refund-${claimedPayment._id}-${requestId}`,
        });
        if (typeof refund?.id !== 'string' || refund.id.length === 0) {
          throw new Error('Stripe returned an invalid refund response.');
        }
      } catch {
        const failedPayment = await payments.markRefundRequestFailed(
          claimedPayment._id,
          requestId,
        );
        if (failedPayment) {
          await notifyWithoutBlocking(
            (value) => notifications.notifyRefundFailed(value),
            failedPayment,
            logger,
          );
        }
        throw stripeRefundApiError();
      }

      const savedPayment = await payments.saveStripeRefundId(
        claimedPayment._id,
        requestId,
        refund.id,
      );
      const latestPayment = savedPayment || await payments.findById(claimedPayment._id);
      if (
        !latestPayment
        || latestPayment.refundRequestId !== requestId
        || latestPayment.stripeRefundId !== refund.id
      ) {
        throw new AppError(
          'The refund was accepted by Stripe but its status could not be saved.',
          500,
          'REFUND_STATE_UPDATE_FAILED',
        );
      }

      return {
        paymentId: String(latestPayment._id),
        stripeRefundId: latestPayment.stripeRefundId,
        refundAmount: latestPayment.refundAmount / 100,
        refundReason: latestPayment.refundReason,
        refundStatus: latestPayment.refundStatus,
      };
    },

    async createCheckoutSession(bookingId, customerId) {
      requireCustomerId(customerId);
      const booking = await bookings.findForCustomer(bookingId, customerId);
      if (!booking) throw bookingNotFound();
      if (booking.bookingStatus === 'cancelled') throw bookingCancelled();

      const successfulPayment = await payments.findSuccessfulForBooking(booking._id);
      if (booking.paymentStatus === 'paid' || successfulPayment) {
        throw paymentAlreadyCompleted();
      }
      if (booking.bookingStatus !== 'completed') throw paymentUnavailable();
      if (booking.paymentStatus !== 'due') throw bookingPaymentNotDue();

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

    listCustomerPayments(query, customerId) {
      requireCustomerId(customerId);
      return payments.listForCustomer(customerId, query);
    },

    async getCustomerPayment(id, customerId) {
      requireCustomerId(customerId);
      const payment = await payments.findForCustomer(id, customerId);
      if (!payment) throw paymentNotFound();
      return payment;
    },

    async getBookingPaymentStatus(bookingId, customerId) {
      requireCustomerId(customerId);
      const booking = await bookings.findForCustomer(bookingId, customerId);
      if (!booking) throw bookingNotFound();

      const latestPayment = await payments.findLatestForBooking(
        booking._id,
        customerId,
      );
      const paymentStatus = latestPayment?.paymentStatus === 'paid'
        ? 'paid'
        : booking.paymentStatus;
      return {
        bookingId: String(booking._id),
        bookingStatus: booking.bookingStatus,
        paymentStatus,
        eligibleForPayment: booking.bookingStatus === 'completed'
          && paymentStatus === 'due',
        latestPayment,
      };
    },

    async handleWebhook(rawBody, signature) {
      if (!webhookSecret) throw webhookConfigurationError();
      if (!Buffer.isBuffer(rawBody) || !signature) {
        throw invalidWebhookSignature();
      }

      const stripe = stripeClientFactory();
      let event;
      try {
        event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
      } catch {
        throw invalidWebhookSignature();
      }

      const eventType = event?.type;
      if (
        !successfulWebhookEvents.has(eventType)
        && !failedWebhookEventStatuses.has(eventType)
        && !refundWebhookEvents.has(eventType)
      ) {
        return { received: true, processed: false };
      }

      if (refundWebhookEvents.has(eventType)) {
        return handleRefundWebhook(event);
      }

      const session = event.data?.object;
      if (typeof session?.id !== 'string') throw invalidWebhookSession();

      const payment = await payments.findByStripeSessionId(session.id);
      if (!payment) throw invalidWebhookSession();

      const booking = await bookings.findById(payment.bookingId);
      if (!booking) throw invalidWebhookSession();
      verifyWebhookSession(payment, booking, session);

      if (successfulWebhookEvents.has(eventType)) {
        if (session.payment_status !== 'paid' || payment.status === 'refunded') {
          return { received: true, processed: false };
        }

        const paymentIntentId = typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id;
        const paymentMethod = payment.status !== 'paid' && paymentIntentId
          ? await retrievePaymentMethod(stripe, paymentIntentId)
          : null;
        let isPaid = payment.status === 'paid';
        let processed = false;
        if (!isPaid) {
          const updatedPayment = await payments.markPaidForSession(
            session.id,
            new Date(),
            paymentIntentId,
            paymentMethod,
          );
          isPaid = Boolean(updatedPayment);
          processed = isPaid;
          if (!isPaid) {
            const latestPayment = await payments.findByStripeSessionId(session.id);
            isPaid = latestPayment?.status === 'paid';
          }
        }
        if (!isPaid) return { received: true, processed: false };

        let paidBooking = booking;
        if (booking.paymentStatus !== 'paid') {
          const updatedBooking = await bookings.markPaidIfCompleted(payment.bookingId);
          if (updatedBooking) {
            processed = true;
            paidBooking = updatedBooking;
          } else {
            const latestBooking = await bookings.findById(payment.bookingId);
            if (latestBooking?.paymentStatus !== 'paid') {
              throw new AppError(
                'The completed booking could not be updated after payment verification.',
                500,
                'PAYMENT_BOOKING_UPDATE_FAILED',
              );
            }
            paidBooking = latestBooking;
          }
        }
        await notifyWithoutBlocking(
          (value) => notifications.notifyPaymentSuccessful(value),
          { ...paidBooking, paymentStatus: 'paid' },
          logger,
        );
        return { received: true, processed };
      }

      const updatedPayment = await payments.updatePendingStatusForSession(
        session.id,
        failedWebhookEventStatuses.get(eventType),
      );
      if (updatedPayment) {
        await notifyWithoutBlocking(
          (value) => notifications.notifyPaymentIssue(
            value,
            updatedPayment.status,
            updatedPayment._id,
          ),
          booking,
          logger,
        );
      }
      return { received: true, processed: Boolean(updatedPayment) };
    },
  };
}

export default createPaymentService();
