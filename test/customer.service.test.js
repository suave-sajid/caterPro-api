import assert from 'node:assert/strict';
import test from 'node:test';
import { createCustomerService } from '../src/modules/customers/customer.service.js';

test('customer profile reads and updates return only customer-owned editable profile data', async () => {
  const calls = [];
  const users = {
    async findCustomerProfileById(id) {
      calls.push(['find', id]);
      return {
        _id: 'customer-1',
        name: 'Taylor',
        email: 'taylor@example.com',
        image: 'https://images.example.com/taylor.png',
        phoneNumber: '+1 555 0100',
        address: '12 Main Street',
        role: 'Customer',
        banned: false,
        password: 'must-not-be-returned',
        updatedAt: new Date('2026-01-03T00:00:00.000Z'),
      };
    },
    async updateCustomerProfile(id, changes) {
      calls.push(['update', id, changes]);
      return {
        _id: 'customer-1',
        name: 'Taylor Example',
        email: 'taylor@example.com',
        image: null,
        phoneNumber: '',
        address: '',
        role: 'Customer',
      };
    },
  };
  const bookings = {
    async dashboardForCustomer(id) {
      calls.push(['dashboard', id]);
      return { totalBookings: 0 };
    },
  };
  const service = createCustomerService({ users, bookings });

  const profile = await service.getProfile('customer-1');
  assert.deepEqual(Object.keys(profile), [
    'id',
    'name',
    'email',
    'image',
    'phoneNumber',
    'address',
    'createdAt',
    'updatedAt',
  ]);
  assert.equal(profile.role, undefined);
  assert.equal(profile.password, undefined);

  await service.updateProfile('customer-1', { name: 'Taylor Example' });
  await service.updateProfileImage('customer-1', null);
  await service.getDashboard('customer-1');
  await service.getDashboardOverview('customer-1');

  assert.deepEqual(calls, [
    ['find', 'customer-1'],
    ['update', 'customer-1', { name: 'Taylor Example' }],
    ['update', 'customer-1', { image: null }],
    ['dashboard', 'customer-1'],
    ['dashboard', 'customer-1'],
  ]);
});

test('customer profile operations report deleted or role-changed accounts', async () => {
  const service = createCustomerService({
    users: {
      async findCustomerProfileById() { return null; },
      async updateCustomerProfile() { return null; },
    },
  });

  await assert.rejects(
    service.getProfile('customer-1'),
    (error) => error.statusCode === 404 && error.code === 'CUSTOMER_NOT_FOUND',
  );
  await assert.rejects(
    service.updateProfile('customer-1', { name: 'Taylor' }),
    (error) => error.statusCode === 404 && error.code === 'CUSTOMER_NOT_FOUND',
  );
});
