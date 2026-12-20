import mongoose from 'mongoose';

const menuItemSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 100,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1000,
    minlength: 1,
    required: true,
  },
  foodCategory: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },
  image: {
    type: String,
    trim: true,
    default: null,
  },
}, {
  id: false,
});

const packageSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 120,
  },
  normalizedName: {
    type: String,
    required: true,
    select: false,
  },
  description: {
    type: String,
    required: true,
    trim: true,
    minlength: 10,
    maxlength: 5000,
  },
  additionalInformation: {
    type: String,
    trim: true,
    maxlength: 5000,
    default: '',
  },
  categoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true,
    index: true,
  },
  pricePerPerson: {
    type: Number,
    required: true,
    min: 0.01,
  },
  minimumGuestCount: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isInteger,
  },
  images: {
    type: [String],
    default: [],
  },
  menuItems: {
    type: [menuItemSchema],
    default: [],
    validate: {
      validator: (items) => items.length <= 100,
      message: 'A package cannot contain more than 100 menu items.',
    },
  },
  managerId: {
    type: String,
    required: true,
    immutable: true,
  },
  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
    required: true,
  },
}, {
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform(document, result) {
      delete result.normalizedName;
      return result;
    },
  },
});

packageSchema.index({ normalizedName: 1 });
packageSchema.index({ status: 1, categoryId: 1, pricePerPerson: 1, createdAt: -1 });

export default mongoose.models.CateringPackage
  || mongoose.model('CateringPackage', packageSchema);
