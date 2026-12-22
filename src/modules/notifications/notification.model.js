import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipientId: {
    type: String,
    required: true,
  },
  recipientRole: {
    type: String,
    enum: ['customer', 'catering-manager', 'admin'],
    required: true,
  },
  eventKey: {
    type: String,
    required: true,
  },
  customerId: {
    type: String,
  },
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
  },
  applicationId: {
    type: String,
  },
  type: {
    type: String,
    enum: [
      'booking_submitted',
      'booking_confirmed',
      'booking_rejected',
      'booking_cancelled',
      'event_preparation_started',
      'event_in_progress',
      'event_completed',
      'event_progress_updated',
      'payment_successful',
      'payment_failed',
      'payment_expired',
      'refund_initiated',
      'refund_completed',
      'refund_failed',
      'manager_application_submitted',
      'manager_application_approved',
      'manager_application_rejected',
      'booking_issue_submitted',
      'booking_issue_under_review',
      'booking_issue_resolved',
      'booking_issue_dismissed',
    ],
    required: true,
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 300,
  },
  isRead: {
    type: Boolean,
    default: false,
  },
  readAt: {
    type: Date,
    default: null,
  },
}, {
  timestamps: true,
  versionKey: false,
});

notificationSchema.index({ recipientRole: 1, recipientId: 1, createdAt: -1 });
notificationSchema.index(
  { recipientRole: 1, recipientId: 1, eventKey: 1 },
  {
    unique: true,
    partialFilterExpression: { eventKey: { $type: 'string' } },
  },
);

export default mongoose.models.Notification
  || mongoose.model('Notification', notificationSchema);
