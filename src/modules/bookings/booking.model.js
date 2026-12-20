import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema({
  customerId: {
    type: String,
    required: true,
  },
  managerId: {
    type: String,
    required: true,
  },
  packageId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CateringPackage',
    required: true,
  },
  eventDate: {
    type: Date,
    required: true,
  },
  eventLocation: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 500,
  },
  guestCount: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isInteger,
  },
  totalPrice: {
    type: Number,
    required: true,
    min: 0.01,
  },
  specialRequests: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: '',
  },
  bookingStatus: {
    type: String,
    enum: ['pending', 'confirmed', 'rejected', 'completed', 'cancelled'],
    required: true,
    default: 'pending',
  },
  eventStatus: {
    type: String,
    enum: ['confirmed', 'preparation', 'in_progress', 'completed'],
  },
  paymentStatus: {
    type: String,
    enum: ['not_due', 'due', 'paid'],
    required: true,
    default: 'not_due',
  },
}, {
  timestamps: true,
  versionKey: false,
});

bookingSchema.index({ customerId: 1, createdAt: -1 });
bookingSchema.index({ customerId: 1, eventDate: 1 });
bookingSchema.index({ managerId: 1, createdAt: -1 });

export default mongoose.models.Booking
  || mongoose.model('Booking', bookingSchema);
