import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema({
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    required: true,
    unique: true,
  },
  customerId: {
    type: String,
    required: true,
  },
  managerId: {
    type: String,
    required: true,
  },
  customerName: {
    type: String,
    trim: true,
    maxlength: 100,
    default: 'CaterPro customer',
  },
  packageName: {
    type: String,
    trim: true,
    maxlength: 120,
    default: 'Catering booking',
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5,
    validate: Number.isInteger,
  },
  comment: {
    type: String,
    required: true,
    trim: true,
    minlength: 3,
    maxlength: 2000,
  },
  isHidden: {
    type: Boolean,
    default: false,
    required: true,
  },
}, {
  timestamps: true,
  versionKey: false,
});

reviewSchema.index({ customerId: 1, createdAt: -1 });
reviewSchema.index({ isHidden: 1, rating: -1, createdAt: -1 });
reviewSchema.index({ managerId: 1, createdAt: -1 });

export default mongoose.models.Review
  || mongoose.model('Review', reviewSchema);
