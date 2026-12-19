import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  customerId: {
    type: String,
    required: true,
  },
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    required: true,
  },
  type: {
    type: String,
    enum: [
      'booking_confirmed',
      'booking_rejected',
      'event_progress_updated',
      'payment_successful',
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

notificationSchema.index({ customerId: 1, createdAt: -1 });
notificationSchema.index({ bookingId: 1, type: 1 }, { unique: true });

export default mongoose.models.Notification
  || mongoose.model('Notification', notificationSchema);
