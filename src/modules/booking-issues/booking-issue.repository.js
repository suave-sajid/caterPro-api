import mongoose from 'mongoose';
import BookingIssue from './booking-issue.model.js';

const sortOptions = {
  created_desc: { createdAt: -1, _id: -1 },
  created_asc: { createdAt: 1, _id: 1 },
  updated_desc: { updatedAt: -1, _id: -1 },
  updated_asc: { updatedAt: 1, _id: 1 },
  status_asc: { status: 1, createdAt: -1, _id: -1 },
  status_desc: { status: -1, createdAt: -1, _id: -1 },
};

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildAdminIssueFilter({ search, status, type } = {}) {
  const filter = {};
  if (status) filter.status = status;
  if (type) filter.type = type;
  if (!search) return filter;

  const alternatives = [
    { description: { $regex: escapeRegExp(search), $options: 'i' } },
    { customerId: search },
    { managerId: search },
  ];
  if (/^[a-f\d]{24}$/i.test(search)) {
    const id = new mongoose.Types.ObjectId(search);
    alternatives.push({ _id: id }, { bookingId: id });
  }
  filter.$or = alternatives;
  return filter;
}

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

export function createBookingIssueRepository({ issueModel = BookingIssue } = {}) {
  return {
    create(data) {
      return issueModel.create(data);
    },

    findActiveForBooking(bookingId) {
      return issueModel.findOne({
        activeBookingId: bookingId,
      }).lean();
    },

    findForCustomer(id, customerId) {
      return issueModel.findOne({ _id: id, customerId }).lean();
    },

    async listForCustomer(customerId, { page, limit }) {
      const filter = { customerId };
      const [items, totalCount] = await Promise.all([
        issueModel.find(filter)
          .sort(sortOptions.created_desc)
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        issueModel.countDocuments(filter),
      ]);
      return { items, pagination: buildPagination(totalCount, page, limit) };
    },

    findById(id) {
      return issueModel.findById(id).lean();
    },

    async listForAdmin(query) {
      const { page, limit, sort } = query;
      const filter = buildAdminIssueFilter(query);
      const [items, totalCount] = await Promise.all([
        issueModel.find(filter)
          .sort(sortOptions[sort])
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        issueModel.countDocuments(filter),
      ]);
      return { items, pagination: buildPagination(totalCount, page, limit) };
    },

    async summary() {
      const [totalIssues, openIssues, underReviewIssues, resolvedIssues, dismissedIssues] =
        await Promise.all([
          issueModel.countDocuments({}),
          issueModel.countDocuments({ status: 'Open' }),
          issueModel.countDocuments({ status: 'Under Review' }),
          issueModel.countDocuments({ status: 'Resolved' }),
          issueModel.countDocuments({ status: 'Dismissed' }),
        ]);
      return {
        totalIssues,
        openIssues,
        underReviewIssues,
        resolvedIssues,
        dismissedIssues,
      };
    },

    updateStatus(id, expectedStatus, update) {
      return issueModel.findOneAndUpdate({
        _id: id,
        status: expectedStatus,
      }, update, {
        new: true,
        runValidators: true,
      }).lean();
    },

    updateNotes(id, adminNotes) {
      return issueModel.findByIdAndUpdate(id, {
        $set: { adminNotes },
      }, {
        new: true,
        runValidators: true,
      }).lean();
    },
  };
}

export default createBookingIssueRepository();
