import mongoose from 'mongoose';

export const bookingIssueTypes = [
  'Service Not Delivered',
  'Service Quality',
  'Incorrect Menu',
  'Payment Issue',
  'Manager Misconduct',
  'Booking Issue',
  'Other',
];

export const bookingIssueStatuses = [
  'Open',
  'Under Review',
  'Resolved',
  'Dismissed',
];

const statusHistorySchema = new mongoose.Schema({
  fromStatus: {
    type: String,
    enum: bookingIssueStatuses,
    default: null,
  },
  toStatus: {
    type: String,
    enum: bookingIssueStatuses,
    required: true,
  },
  changedBy: {
    type: String,
    required: true,
  },
  changedByRole: {
    type: String,
    enum: ['customer', 'admin'],
    required: true,
  },
  changedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
  resolutionMessage: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: null,
  },
}, {
  _id: false,
});

const bookingIssueSchema = new mongoose.Schema({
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
  type: {
    type: String,
    enum: bookingIssueTypes,
    required: true,
  },
  description: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 5000,
  },
  status: {
    type: String,
    enum: bookingIssueStatuses,
    required: true,
    default: 'Open',
  },
  adminNotes: {
    type: String,
    trim: true,
    maxlength: 5000,
    default: '',
  },
  resolutionMessage: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: null,
  },
  resolvedBy: {
    type: String,
    default: null,
  },
  resolvedAt: {
    type: Date,
    default: null,
  },
  statusHistory: {
    type: [statusHistorySchema],
    default: [],
  },
  activeBookingId: {
    type: mongoose.Schema.Types.ObjectId,
    select: false,
  },
}, {
  timestamps: true,
  versionKey: false,
});

bookingIssueSchema.index({ customerId: 1, createdAt: -1 });
bookingIssueSchema.index({ status: 1, createdAt: -1 });
bookingIssueSchema.index({ type: 1, createdAt: -1 });
bookingIssueSchema.index(
  { activeBookingId: 1 },
  { unique: true, sparse: true },
);

export default mongoose.models.BookingIssue
  || mongoose.model('BookingIssue', bookingIssueSchema);
