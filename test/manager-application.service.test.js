import assert from 'node:assert/strict';
import test from 'node:test';
import { createManagerApplicationService } from '../src/modules/manager-applications/manager-application.service.js';

const userId = 'customer-1';
const input = {
  businessName: 'Maple Catering',
  businessDescription: 'Seasonal event catering.',
  businessContactNumber: '+880 1712 345678',
  businessAddress: 'Dhaka, Bangladesh',
};

function application(status = 'pending') {
  return {
    id: userId,
    name: 'Customer One',
    email: 'customer@example.com',
    role: status === 'approved' ? 'Catering Manager' : 'Customer',
    managerApplicationStatus: status,
    managerApplicationBusinessName: input.businessName,
    managerApplicationBusinessDescription: input.businessDescription,
    managerApplicationBusinessContactNumber: input.businessContactNumber,
    managerApplicationBusinessAddress: input.businessAddress,
    managerApplicationSubmittedAt: new Date('2026-01-02T03:04:05.000Z'),
    managerApplicationReviewedAt: new Date('2026-01-03T03:04:05.000Z'),
  };
}

test('customers submit applications using their authenticated identity', async () => {
  const calls = [];
  const service = createManagerApplicationService({
    users: {
      async findById(id) {
        assert.equal(id, userId);
        return { id, role: 'Customer', name: 'Customer One' };
      },
      async findManagerApplicationByUser() { return null; },
      async submitManagerApplication(id, details) {
        calls.push([id, details]);
        return application();
      },
    },
    notifications: {
      async notifyManagerApplicationSubmitted(value) {
        calls.push(['notified', value.userId]);
      },
    },
  });

  const result = await service.submit(userId, input);

  assert.equal(result.status, 'pending');
  assert.equal(result.businessName, input.businessName);
  assert.deepEqual(calls, [
    [userId, input],
    ['notified', userId],
  ]);
});

test('customers without an application receive a clean empty result', async () => {
  const service = createManagerApplicationService({
    users: {
      async findManagerApplicationByUser() { return null; },
    },
  });

  assert.equal(await service.getMine(userId), null);
});

test('submissions reject non-customers and duplicate pending applications', async () => {
  const managerService = createManagerApplicationService({
    users: {
      async findById() { return { role: 'Catering Manager' }; },
    },
  });
  await assert.rejects(
    managerService.submit(userId, input),
    (error) => error.code === 'MANAGER_APPLICATION_NOT_ALLOWED',
  );

  const pendingService = createManagerApplicationService({
    users: {
      async findById() { return { role: 'Customer' }; },
      async findManagerApplicationByUser() {
        return { managerApplicationStatus: 'pending' };
      },
    },
  });
  await assert.rejects(
    pendingService.submit(userId, input),
    (error) => error.code === 'MANAGER_APPLICATION_PENDING',
  );
});

test('admins review applications and the applicant receives a decision notification', async () => {
  const calls = [];
  const service = createManagerApplicationService({
    users: {
      async reviewManagerApplication(id, decision, reviewerId) {
        calls.push([id, decision, reviewerId]);
        return application(decision);
      },
    },
    notifications: {
      async notifyManagerApplicationDecision(value, decision) {
        calls.push(['notified', value.userId, decision]);
      },
    },
  });

  const result = await service.review(userId, 'approved', 'admin-1');

  assert.equal(result.status, 'approved');
  assert.deepEqual(calls, [
    [userId, 'approved', 'admin-1'],
    ['notified', userId, 'approved'],
  ]);
});
