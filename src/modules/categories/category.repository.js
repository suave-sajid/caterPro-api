import Category from './category.model.js';

export default {
  create(data) {
    return Category.create(data);
  },

  findActive() {
    return Category.find({ isActive: true }).sort({ name: 1 }).lean();
  },

  findAll() {
    return Category.find({}).sort({ name: 1 }).lean();
  },

  findActiveIds() {
    return Category.distinct('_id', { isActive: true });
  },

  findActiveById(id) {
    return Category.findOne({ _id: id, isActive: true }).lean();
  },

  findById(id) {
    return Category.findById(id).lean();
  },

  updateById(id, changes) {
    return Category.findByIdAndUpdate(id, changes, {
      new: true,
      runValidators: true,
    }).lean();
  },

  setActive(id, isActive) {
    return Category.findByIdAndUpdate(id, { isActive }, {
      new: true,
      runValidators: true,
    }).lean();
  },

  deleteById(id) {
    return Category.findByIdAndDelete(id).lean();
  },
};
