import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema({
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    required: true,
  },
  customerId: {
    type: String,
    required: true,
  },
  managerId: {
    type: String,
    required: true,
  },
  stripeSessionId: {
    type: String,
    trim: true,
    minlength: 1,
  },
  stripePaymentIntentId: {
    type: String,
    trim: true,
    minlength: 1,
  },
  paymentMethod: {
    type: String,
    trim: true,
    minlength: 1,
    maxlength: 50,
  },
  amount: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isSafeInteger,
      message: 'Amount must be an integer number of paisa.',
    },
  },
  currency: {
    type: String,
    trim: true,
    lowercase: true,
    match: /^[a-z]{3}$/,
    default: 'bdt',
  },
  status: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'cancelled', 'refunded'],
    required: true,
    default: 'pending',
  },
  paidAt: {
    type: Date,
  },
  stripeRefundId: {
    type: String,
    trim: true,
    minlength: 1,
  },
  refundAmount: {
    type: Number,
    min: 1,
    validate: {
      validator: Number.isSafeInteger,
      message: 'Refund amount must be an integer number of paisa.',
    },
  },
  refundReason: {
    type: String,
    enum: ['requested_by_customer', 'duplicate', 'fraudulent'],
  },
  refundStatus: {
    type: String,
    enum: ['pending', 'succeeded', 'failed'],
  },
  refundRequestedBy: {
    type: String,
    trim: true,
    minlength: 1,
  },
  refundRequestedAt: {
    type: Date,
  },
  refundedAt: {
    type: Date,
  },
  refundRequestId: {
    type: String,
    trim: true,
    minlength: 1,
  },
}, {
  timestamps: true,
  versionKey: false,
});

paymentSchema.index({ bookingId: 1, createdAt: -1 });
paymentSchema.index({ bookingId: 1 }, {
  unique: true,
  partialFilterExpression: { status: 'paid' },
  name: 'unique_paid_payment_per_booking',
});
paymentSchema.index({ bookingId: 1 }, {
  unique: true,
  partialFilterExpression: { status: 'pending' },
  name: 'unique_pending_payment_per_booking',
});
paymentSchema.index({ customerId: 1, createdAt: -1 });
paymentSchema.index({ managerId: 1, createdAt: -1 });
paymentSchema.index({ stripeSessionId: 1 }, {
  unique: true,
  partialFilterExpression: { stripeSessionId: { $type: 'string' } },
});
paymentSchema.index({ stripePaymentIntentId: 1 }, {
  unique: true,
  partialFilterExpression: { stripePaymentIntentId: { $type: 'string' } },
});
paymentSchema.index({ refundRequestId: 1 }, {
  unique: true,
  partialFilterExpression: { refundRequestId: { $type: 'string' } },
});
paymentSchema.index({ stripeRefundId: 1 }, {
  unique: true,
  partialFilterExpression: { stripeRefundId: { $type: 'string' } },
});

export default mongoose.models.Payment
  || mongoose.model('Payment', paymentSchema);
