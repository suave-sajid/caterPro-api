import assert from 'node:assert/strict';
import test from 'node:test';
import { createUserRepository } from '../src/modules/users/user.repository.js';

function createCollection({
  listedUsers = [],
  matchedUser = null,
  updateMatched = true,
} = {}) {
  const calls = [];
  const collection = {
    find(filter, options) {
      calls.push(['find', filter, options]);
      return {
        sort(sort) {
          calls.push(['sort', sort]);
          return this;
        },
        skip(skip) {
          calls.push(['skip', skip]);
          return this;
        },
        limit(limit) {
          calls.push(['limit', limit]);
          return this;
        },
        async toArray() {
          return listedUsers;
        },
      };
    },
    async countDocuments(filter) {
      calls.push(['countDocuments', filter]);
      return listedUsers.length;
    },
    async findOne(filter, options) {
      calls.push(['findOne', filter, options]);
      return matchedUser;
    },
    async updateOne(filter, update) {
      calls.push(['updateOne', filter, update]);
      return { matchedCount: updateMatched ? 1 : 0 };
    },
  };
  return { collection, calls };
}

test('user repository searches, filters roles and status, and paginates safely', async () => {
  const { collection, calls } = createCollection({
    listedUsers: [{ id: 'manager-1', role: 'Catering Manager' }],
  });
  const repository = createUserRepository({ getCollection: () => collection });
  const result = await repository.list({
    page: 2,
    limit: 5,
    search: 'a.*',
    role: 'catering-manager',
    status: 'inactive',
  });

  const filter = calls.find(([name]) => name === 'find')[1];
  const projection = calls.find(([name]) => name === 'find')[2].projection;
  assert.deepEqual(filter.role.$in, [
    'Catering Manager',
    'catering manager',
    'catering-manager',
    'catering_manager',
    'cateringmanager',
    'Manager',
    'manager',
  ]);
  assert.equal(filter.banned, true);
  assert.equal(filter.$or[0].name.source, 'a\\.\\*');
  assert.equal(projection.image, 1);
  assert.equal(calls.find(([name]) => name === 'skip')[1], 5);
  assert.equal(result.pagination.pageSize, 5);
  assert.equal(result.items[0].id, 'manager-1');
});

test('booking search resolves participant IDs by name or email without exposing extra fields', async () => {
  const participants = [
    { id: 'customer-1', role: 'Customer', name: 'Taylor' },
    { _id: 'manager-1', role: 'Catering Manager', email: 'taylor@example.com' },
  ];
  const { collection, calls } = createCollection({ listedUsers: participants });
  const repository = createUserRepository({ getCollection: () => collection });

  assert.deepEqual(
    await repository.findBookingParticipantIdsBySearch('Taylor'),
    { customerIds: ['customer-1'], managerIds: ['manager-1'] },
  );
  const [name, filter, options] = calls[0];
  assert.equal(name, 'find');
  assert.equal(filter.$or[0].name.source, 'Taylor');
  assert.deepEqual(filter.role.$in, [
    'Customer',
    'customer',
    'Catering Manager',
    'catering manager',
    'catering-manager',
    'catering_manager',
    'cateringmanager',
    'Manager',
    'manager',
  ]);
  assert.deepEqual(options.projection, { _id: 1, id: 1, role: 1 });
});

test('user ID lookup supports Better Auth IDs and omits sensitive fields', async () => {
  const user = { _id: 'user-id', id: 'user-id', role: 'Admin', banned: false };
  const { collection, calls } = createCollection({ matchedUser: user });
  const repository = createUserRepository({ getCollection: () => collection });

  assert.equal(await repository.findAuthUserById('user-id'), user);
  const [, filter, options] = calls[0];
  assert.deepEqual(filter.$or, [{ id: 'user-id' }, { _id: 'user-id' }]);
  assert.deepEqual(options.projection, { _id: 1, id: 1, role: 1, banned: 1 });
});

test('user role and manager status updates are guarded by the current role', async () => {
  const user = { _id: 'manager-id', id: 'manager-id', role: 'Catering Manager' };
  const { collection, calls } = createCollection({ matchedUser: user });
  const repository = createUserRepository({ getCollection: () => collection });
  await repository.updateRole('manager-id', 'Customer', ['Customer', 'Catering Manager']);
  await repository.setManagerActive('manager-id', false);

  const updates = calls.filter(([name]) => name === 'updateOne');
  assert.deepEqual(updates[0][1].role, {
    $in: ['Customer', 'Catering Manager'],
    $eq: 'Catering Manager',
  });
  assert.deepEqual(updates[1][2].$set, {
    banned: true,
    banReason: 'Deactivated by administrator',
  });
});

test('customer profile updates are scoped to customer roles and project only profile fields', async () => {
  const user = {
    _id: 'customer-id',
    id: 'customer-id',
    role: 'Customer',
    name: 'Taylor',
    email: 'taylor@example.com',
  };
  const { collection, calls } = createCollection({ matchedUser: user });
  const repository = createUserRepository({ getCollection: () => collection });

  await repository.updateCustomerProfile('customer-id', { name: 'Taylor Example' });

  const lookups = calls.filter(([name]) => name === 'findOne');
  assert.deepEqual(lookups[1][2].projection, {
    _id: 1,
    id: 1,
    name: 1,
    email: 1,
    image: 1,
    phoneNumber: 1,
    address: 1,
    createdAt: 1,
    updatedAt: 1,
  });
  const update = calls.find(([name]) => name === 'updateOne');
  assert.deepEqual(update[1].role, { $in: ['Customer', 'customer'], $eq: 'Customer' });
  assert.equal(update[2].$set.name, 'Taylor Example');
  assert.ok(update[2].$set.updatedAt instanceof Date);
});

test('manager profile updates are role-scoped and allow only personal and business fields', async () => {
  const user = {
    _id: 'manager-id',
    id: 'manager-id',
    role: 'Catering Manager',
    name: 'Taylor',
    email: 'taylor@example.com',
  };
  const { collection, calls } = createCollection({ matchedUser: user });
  const repository = createUserRepository({ getCollection: () => collection });

  await repository.updateManagerProfile('manager-id', {
    name: 'Taylor Smith',
    businessName: 'Taylor Catering',
    email: 'changed@example.com',
    role: 'Admin',
    managerId: 'another-manager',
  });

  const lookups = calls.filter(([name]) => name === 'findOne');
  assert.deepEqual(lookups[0][1].role.$in, [
    'Catering Manager',
    'catering manager',
    'catering-manager',
    'catering_manager',
    'cateringmanager',
    'Manager',
    'manager',
  ]);
  assert.deepEqual(lookups[0][2].projection, {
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
  });

  const update = calls.find(([name]) => name === 'updateOne');
  assert.deepEqual(update[1].role, {
    $in: [
      'Catering Manager',
      'catering manager',
      'catering-manager',
      'catering_manager',
      'cateringmanager',
      'Manager',
      'manager',
    ],
    $eq: 'Catering Manager',
  });
  assert.deepEqual(update[2].$set, {
    name: 'Taylor Smith',
    businessName: 'Taylor Catering',
    updatedAt: update[2].$set.updatedAt,
  });
  assert.ok(update[2].$set.updatedAt instanceof Date);
});

test('manager application submission is customer-scoped and stores validated business details only', async () => {
  const user = {
    _id: 'customer-id',
    id: 'customer-id',
    role: 'Customer',
    banned: false,
  };
  const { collection, calls } = createCollection({ matchedUser: user });
  const repository = createUserRepository({ getCollection: () => collection });
  const details = {
    businessName: 'Maple Catering',
    businessDescription: 'Seasonal events.',
    businessContactNumber: '+880 1712 345678',
    businessAddress: 'Dhaka, Bangladesh',
  };

  await repository.submitManagerApplication('customer-id', details);

  const update = calls.find(([name]) => name === 'updateOne');
  assert.deepEqual(update[1].role, { $in: ['Customer', 'customer'], $eq: 'Customer' });
  assert.equal(update[1].managerApplicationStatus.$ne, 'pending');
  assert.deepEqual(
    Object.fromEntries(Object.entries(update[2].$set).filter(([key]) => key !== 'updatedAt' && key !== 'managerApplicationSubmittedAt')),
    {
      managerApplicationStatus: 'pending',
      managerApplicationBusinessName: details.businessName,
      managerApplicationBusinessDescription: details.businessDescription,
      managerApplicationBusinessContactNumber: details.businessContactNumber,
      managerApplicationBusinessAddress: details.businessAddress,
    },
  );
  assert.deepEqual(update[2].$unset, {
    managerApplicationReviewedAt: '',
    managerApplicationReviewedBy: '',
  });
});

test('approving a pending manager application atomically promotes the existing user and copies business fields', async () => {
  const user = {
    _id: 'customer-id',
    id: 'customer-id',
    role: 'Customer',
    managerApplicationStatus: 'pending',
    managerApplicationBusinessName: 'Maple Catering',
    managerApplicationBusinessDescription: 'Seasonal events.',
    managerApplicationBusinessContactNumber: '+880 1712 345678',
    managerApplicationBusinessAddress: 'Dhaka, Bangladesh',
  };
  const { collection, calls } = createCollection({ matchedUser: user });
  const repository = createUserRepository({ getCollection: () => collection });

  await repository.reviewManagerApplication('customer-id', 'approved', 'admin-1');

  const update = calls.find(([name]) => name === 'updateOne');
  assert.deepEqual(update[1].role, { $in: ['Customer', 'customer'], $eq: 'Customer' });
  assert.equal(update[1].managerApplicationStatus, 'pending');
  assert.deepEqual(
    Object.fromEntries(Object.entries(update[2].$set).filter(([key]) => !['managerApplicationReviewedAt', 'updatedAt'].includes(key))),
    {
      managerApplicationStatus: 'approved',
      managerApplicationReviewedBy: 'admin-1',
      role: 'Catering Manager',
      businessName: user.managerApplicationBusinessName,
      businessDescription: user.managerApplicationBusinessDescription,
      businessContactNumber: user.managerApplicationBusinessContactNumber,
      businessAddress: user.managerApplicationBusinessAddress,
    },
  );
  assert.ok(update[2].$set.managerApplicationReviewedAt instanceof Date);
});

test('manager application lookup requires a submitted application status', async () => {
  const { collection, calls } = createCollection({
    matchedUser: { id: 'customer-id', role: 'Customer' },
  });
  const repository = createUserRepository({ getCollection: () => collection });

  await repository.findManagerApplicationByUser('customer-id');

  const lookup = calls.find(([name]) => name === 'findOne');
  assert.deepEqual(lookup[1].managerApplicationStatus, {
    $in: ['pending', 'approved', 'rejected'],
  });
  assert.equal(lookup[2].projection.managerApplicationBusinessName, 1);
});
