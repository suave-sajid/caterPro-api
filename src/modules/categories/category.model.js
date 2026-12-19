import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },
  normalizedName: {
    type: String,
    required: true,
    select: false,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: '',
  },
  image: {
    type: String,
    trim: true,
    default: null,
  },
  isActive: {
    type: Boolean,
    default: true,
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

categorySchema.index({ normalizedName: 1 }, { unique: true });
categorySchema.index({ isActive: 1, name: 1 });

export default mongoose.models.Category
  || mongoose.model('Category', categorySchema);
