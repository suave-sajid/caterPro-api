import assert from 'node:assert/strict';
import test from 'node:test';
import { createUserService } from '../src/modules/users/user.service.js';

function createHarness() {
  const users = new Map([
    ['customer-1', {
      id: 'customer-1',
      name: 'Customer One',
      email: 'customer@example.com',
      role: 'Customer',
      banned: false,
      password: 'never expose',
    }],
    ['manager-1', {
      id: 'manager-1',
      name: 'Manager One',
      image: 'https://example.com/manager.png',
      role: 'Catering Manager',
      banned: false,
    }],
    ['admin-1', {
      id: 'admin-1',
      name: 'Admin One',
      role: 'Admin',
      banned: false,
    }],
  ]);
  const calls = [];
  const repository = {
    async findById(id) {
      return users.get(id) ?? null;
    },
    async updateRole(id, role, allowedCurrentRoles) {
      const user = users.get(id);
      calls.push(['updateRole', id, role, allowedCurrentRoles]);
      if (!user || !allowedCurrentRoles.includes(user.role)) return null;
      user.role = role;
      return user;
    },
    async setManagerActive(id, active) {
      const user = users.get(id);
      calls.push(['setManagerActive', id, active]);
      if (!user || !['Catering Manager', 'Manager', 'manager'].includes(user.role)) return null;
      user.banned = !active;
      return user;
    },
    async list(query) {
      calls.push(['list', query]);
      return { items: [users.get('customer-1')], pagination: { currentPage: query.page } };
    },
  };

  return { service: createUserService(repository), users, calls };
}

test('admin user service supports manager authorization, safe role updates, and activation', async () => {
  const { service, users, calls } = createHarness();
  const approved = await service.authorizeManager('customer-1');
  assert.equal(approved.role, 'Catering Manager');
  assert.equal(approved.password, undefined);

  const roleUpdated = await service.updateRole('manager-1', 'Customer');
  assert.equal(roleUpdated.role, 'Customer');

  await service.authorizeManager('customer-1');
  await service.setManagerActive('customer-1', false);
  assert.equal(users.get('customer-1').banned, true);
  assert.equal((await service.getById('customer-1')).active, false);
  assert.equal((await service.getById('manager-1')).image, 'https://example.com/manager.png');
  await service.setManagerActive('customer-1', true);
  assert.equal(users.get('customer-1').banned, false);

  assert.deepEqual(calls.filter(([method]) => method === 'updateRole')[0].slice(1, 3), [
    'customer-1',
    'Catering Manager',
  ]);
});

test('admin user service can assign Admin but protects existing administrator accounts', async () => {
  const { service, calls } = createHarness();

  const promoted = await service.updateRole('customer-1', 'Admin');
  assert.equal(promoted.role, 'Admin');
  assert.equal(promoted.password, undefined);
  await assert.rejects(
    service.updateRole('admin-1', 'Customer'),
    (error) => error.statusCode === 403 && error.code === 'ROLE_CHANGE_FORBIDDEN',
  );
  await assert.rejects(
    service.authorizeManager('admin-1'),
    (error) => error.statusCode === 403 && error.code === 'ROLE_CHANGE_FORBIDDEN',
  );
  assert.deepEqual(calls.filter(([method]) => method === 'updateRole').map(([, id, role]) => [id, role]), [
    ['customer-1', 'Admin'],
  ]);
});

test('only manager accounts can be activated or deactivated', async () => {
  const { service, calls } = createHarness();

  await assert.rejects(
    service.setManagerActive('customer-1', false),
    (error) => error.statusCode === 409 && error.code === 'NOT_A_MANAGER',
  );
  assert.equal(calls.some(([method]) => method === 'setManagerActive'), false);
});
