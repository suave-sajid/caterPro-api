import mongoose from 'mongoose';

const userProjection = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  banned: 1,
  createdAt: 1,
};

const customerProfileProjection = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  image: 1,
  phoneNumber: 1,
  address: 1,
  createdAt: 1,
  updatedAt: 1,
};

const managerProfileProjection = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  businessName: 1,
  businessDescription: 1,
  businessContactNumber: 1,
  businessAddress: 1,
  businessImage: 1,
  createdAt: 1,
  updatedAt: 1,
};

const managerApplicationProjection = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  role: 1,
  managerApplicationStatus: 1,
  managerApplicationSubmittedAt: 1,
  managerApplicationReviewedAt: 1,
  managerApplicationBusinessName: 1,
  managerApplicationBusinessDescription: 1,
  managerApplicationBusinessContactNumber: 1,
  managerApplicationBusinessAddress: 1,
};

const editableManagerProfileFields = [
  'name',
  'image',
  'businessName',
  'businessDescription',
  'businessContactNumber',
  'businessAddress',
  'businessImage',
];

export const customerRoles = ['Customer', 'customer'];
export const managerRoles = [
  'Catering Manager',
  'catering manager',
  'catering-manager',
  'catering_manager',
  'cateringmanager',
  'Manager',
  'manager',
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getUserIdFilter(id) {
  const alternatives = [{ id }, { _id: id }];
  if (mongoose.Types.ObjectId.isValid(id)) {
    alternatives.push({ _id: new mongoose.Types.ObjectId(id) });
  }
  return { $or: alternatives };
}

function buildPagination(totalCount, page, limit) {
  return {
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    pageSize: limit,
  };
}

export function createUserRepository({
  getCollection = () => mongoose.connection.db.collection('user'),
} = {}) {
  async function findById(id) {
    return getCollection().findOne(getUserIdFilter(id), { projection: userProjection });
  }

  function findCustomerProfileById(id) {
    return getCollection().findOne({
      ...getUserIdFilter(id),
      role: { $in: customerRoles },
    }, {
      projection: customerProfileProjection,
    });
  }

  function findManagerProfileById(id) {
    return getCollection().findOne({
      ...getUserIdFilter(id),
      role: { $in: managerRoles },
    }, {
      projection: managerProfileProjection,
    });
  }

  function findManagerApplicationByUser(id) {
    return getCollection().findOne({
      ...getUserIdFilter(id),
      managerApplicationStatus: { $in: ['pending', 'approved', 'rejected'] },
    }, {
      projection: managerApplicationProjection,
    });
  }

  return {
    async list({ page, limit, search, role, status }) {
      const filter = {
        role: {
          $in: role === 'customer'
            ? customerRoles
            : role === 'catering-manager'
              ? managerRoles
              : [...customerRoles, ...managerRoles],
        },
      };

      if (search) {
        const pattern = new RegExp(escapeRegex(search), 'i');
        filter.$or = [{ name: pattern }, { email: pattern }];
      }
      if (status === 'active') filter.banned = { $ne: true };
      if (status === 'inactive') filter.banned = true;

      const users = getCollection();
      const [items, totalCount] = await Promise.all([
        users.find(filter, { projection: userProjection })
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
        users.countDocuments(filter),
      ]);

      return {
        items,
        pagination: buildPagination(totalCount, page, limit),
      };
    },

    findById,

    findCustomerProfileById,

    findManagerProfileById,

    findManagerApplicationByUser,

    async submitManagerApplication(id, application) {
      const user = await findById(id);
      if (!user || !customerRoles.includes(user.role) || user.banned === true) return null;

      const now = new Date();
      const result = await getCollection().updateOne({
        _id: user._id,
        role: { $in: customerRoles, $eq: user.role },
        managerApplicationStatus: { $ne: 'pending' },
        banned: { $ne: true },
      }, {
        $set: {
          managerApplicationStatus: 'pending',
          managerApplicationSubmittedAt: now,
          managerApplicationBusinessName: application.businessName,
          managerApplicationBusinessDescription: application.businessDescription,
          managerApplicationBusinessContactNumber: application.businessContactNumber,
          managerApplicationBusinessAddress: application.businessAddress,
          updatedAt: now,
        },
        $unset: {
          managerApplicationReviewedAt: '',
          managerApplicationReviewedBy: '',
        },
      });
      if (result.matchedCount === 0) return null;
      return findManagerApplicationByUser(id);
    },

    async listManagerApplications({ page, limit, search }) {
      const filter = {
        role: { $in: customerRoles },
        managerApplicationStatus: 'pending',
      };
      if (search) {
        const pattern = new RegExp(escapeRegex(search), 'i');
        filter.$or = [
          { name: pattern },
          { email: pattern },
          { managerApplicationBusinessName: pattern },
        ];
      }

      const [items, totalCount] = await Promise.all([
        getCollection().find(filter, {
          projection: managerApplicationProjection,
        })
          .sort({ managerApplicationSubmittedAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
        getCollection().countDocuments(filter),
      ]);
      return {
        items,
        pagination: buildPagination(totalCount, page, limit),
      };
    },

    async reviewManagerApplication(id, decision, reviewerId) {
      const user = await findManagerApplicationByUser(id);
      if (!user || !customerRoles.includes(user.role)) return null;

      const now = new Date();
      const set = {
        managerApplicationStatus: decision,
        managerApplicationReviewedAt: now,
        managerApplicationReviewedBy: reviewerId,
        updatedAt: now,
      };
      if (decision === 'approved') {
        Object.assign(set, {
          role: 'Catering Manager',
          businessName: user.managerApplicationBusinessName,
          businessDescription: user.managerApplicationBusinessDescription,
          businessContactNumber: user.managerApplicationBusinessContactNumber,
          businessAddress: user.managerApplicationBusinessAddress,
        });
      }

      const result = await getCollection().updateOne({
        _id: user._id,
        role: { $in: customerRoles, $eq: user.role },
        managerApplicationStatus: 'pending',
        banned: { $ne: true },
      }, { $set: set });
      if (result.matchedCount === 0) return null;
      return findManagerApplicationByUser(id);
    },

    async updateCustomerProfile(id, changes) {
      const user = await findById(id);
      if (!user || !customerRoles.includes(user.role)) return null;

      const result = await getCollection().updateOne({
        _id: user._id,
        role: { $in: customerRoles, $eq: user.role },
      }, {
        $set: {
          ...changes,
          updatedAt: new Date(),
        },
      });
      if (result.matchedCount === 0) return null;
      return findCustomerProfileById(id);
    },

    async updateManagerProfile(id, changes) {
      const user = await findManagerProfileById(id);
      if (!user) return null;

      const profileChanges = Object.fromEntries(
        editableManagerProfileFields
          .filter((field) => Object.hasOwn(changes, field))
          .map((field) => [field, changes[field]]),
      );
      if (Object.keys(profileChanges).length === 0) return null;

      const result = await getCollection().updateOne({
        _id: user._id,
        role: { $in: managerRoles, $eq: user.role },
      }, {
        $set: {
          ...profileChanges,
          updatedAt: new Date(),
        },
      });
      if (result.matchedCount === 0) return null;
      return findManagerProfileById(id);
    },

    findAuthUserById(id) {
      return getCollection().findOne(getUserIdFilter(id), {
        projection: { _id: 1, id: 1, role: 1, banned: 1 },
      });
    },

    async findAdminIds() {
      const admins = await getCollection().find({
        role: { $in: ['admin', 'Admin', 'administrator', 'Administrator'] },
        banned: { $ne: true },
      }, {
        projection: { _id: 1, id: 1 },
      }).toArray();
      return admins.map((admin) => String(admin.id ?? admin._id));
    },

    async findCustomerIdsByName(name) {
      const pattern = new RegExp(escapeRegex(name), 'i');
      const customers = await getCollection().find({
        role: { $in: customerRoles },
        name: pattern,
      }, {
        projection: { _id: 1, id: 1 },
      }).toArray();
      return customers.map((customer) => String(customer.id ?? customer._id));
    },

    async findBookingParticipantIdsBySearch(search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      const participants = await getCollection().find({
        role: { $in: [...customerRoles, ...managerRoles] },
        $or: [{ name: pattern }, { email: pattern }],
      }, {
        projection: { _id: 1, id: 1, role: 1 },
      }).toArray();

      return participants.reduce((result, participant) => {
        const id = String(participant.id ?? participant._id);
        const target = customerRoles.includes(participant.role)
          ? result.customerIds
          : result.managerIds;
        target.push(id);
        return result;
      }, { customerIds: [], managerIds: [] });
    },

    async updateRole(id, role, allowedCurrentRoles) {
      const user = await findById(id);
      if (!user) return null;

      const result = await getCollection().updateOne({
        _id: user._id,
        role: { $in: allowedCurrentRoles, $eq: user.role },
      }, {
        $set: { role },
      });
      if (result.matchedCount === 0) return null;
      return findById(id);
    },

    async setManagerActive(id, active) {
      const user = await findById(id);
      if (!user) return null;

      const result = await getCollection().updateOne({
        _id: user._id,
        role: { $in: managerRoles, $eq: user.role },
      }, active ? {
        $set: { banned: false },
        $unset: { banReason: '', banExpires: '' },
      } : {
        $set: {
          banned: true,
          banReason: 'Deactivated by administrator',
        },
        $unset: { banExpires: '' },
      });
      if (result.matchedCount === 0) return null;
      return findById(id);
    },
  };
}

export default createUserRepository();
