import mongoose from 'mongoose';

const userProjection = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  role: 1,
  banned: 1,
  createdAt: 1,
};

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

export default {
  async list({ page, limit }) {
    const users = mongoose.connection.db.collection('user');
    const [items, totalCount] = await Promise.all([
      users.find({}, { projection: userProjection })
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      users.countDocuments({}),
    ]);

    return {
      items,
      pagination: buildPagination(totalCount, page, limit),
    };
  },
};
