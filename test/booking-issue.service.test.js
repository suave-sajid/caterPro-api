import assert from 'node:assert/strict';
import test from 'node:test';
import BookingIssue from '../src/modules/booking-issues/booking-issue.model.js';
import { buildAdminIssueFilter } from '../src/modules/booking-issues/booking-issue.repository.js';
import { createBookingIssueService } from '../src/modules/booking-issues/booking-issue.service.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';
const issueId = '64b64c0f9f1f1f1f1f1f3333';

function createIssue(overrides = {}) {
  return {
    _id: issueId,
    bookingId,
    customerId: 'customer-1',
    managerId: 'manager-1',
    type: 'Service Quality',
    description: 'Some included menu items were missing.',
    status: 'Open',
    adminNotes: 'Internal follow-up only.',
    resolutionMessage: null,
    resolvedBy: null,
    resolvedAt: null,
    statusHistory: [],
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

test('booking issue model has constrained enums and a unique active-booking index', () => {
  const indexes = BookingIssue.schema.indexes();
  assert.ok(indexes.some(([fields, options]) => (
    fields.activeBookingId === 1 && options.unique === true && options.sparse === true
  )));
  assert.deepEqual(
    BookingIssue.schema.path('status').enumValues,
    ['Open', 'Under Review', 'Resolved', 'Dismissed'],
  );
  assert.deepEqual(
    BookingIssue.schema.path('type').enumValues,
    [
      'Service Not Delivered',
      'Service Quality',
      'Incorrect Menu',
      'Payment Issue',
      'Manager Misconduct',
      'Booking Issue',
      'Other',
    ],
  );
});

test('customer creates an issue for an eligible owned booking with derived ownership and notification', async () => {
  const calls = [];
  const issue = createIssue();
  const service = createBookingIssueService({
    bookings: {
      async findForCustomer(id, customerId) {
        assert.equal(id, bookingId);
        assert.equal(customerId, 'customer-1');
        return {
          _id: bookingId,
          customerId,
          managerId: 'manager-1',
          bookingStatus: 'confirmed',
          eventStatus: 'confirmed',
        };
      },
    },
    issues: {
      async findActiveForBooking() { return null; },
      async create(data) {
        calls.push(data);
        return { ...issue, ...data };
      },
    },
    notifications: {
      async notifyBookingIssueSubmitted(value) {
        calls.push(value);
      },
    },
    logger: { error() { assert.fail('notification should succeed'); } },
    clock: () => new Date('2026-12-02T00:00:00.000Z'),
  });

  const result = await service.create({
    bookingId,
    type: 'Service Quality',
    description: 'Some included menu items were missing.',
  }, 'customer-1');

  assert.equal(result.status, 'Open');
  assert.equal(result.managerId, 'manager-1');
  assert.equal(Object.hasOwn(result, 'adminNotes'), false);
  assert.equal(calls[0].customerId, 'customer-1');
  assert.equal(calls[0].managerId, 'manager-1');
  assert.equal(calls[0].statusHistory[0].toStatus, 'Open');
  assert.equal(calls[1].status, 'Open');
});

test('customer issue creation rejects missing ownership, ineligible bookings, and active duplicates', async () => {
  const input = {
    bookingId,
    type: 'Service Quality',
    description: 'Some included menu items were missing.',
  };
  const noOwnedBooking = createBookingIssueService({
    bookings: { async findForCustomer() { return null; } },
    issues: {},
  });
  await assert.rejects(
    noOwnedBooking.create(input, 'customer-2'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );

  const pendingBooking = createBookingIssueService({
    bookings: {
      async findForCustomer() {
        return { _id: bookingId, managerId: 'manager-1', bookingStatus: 'pending' };
      },
    },
    issues: {},
  });
  await assert.rejects(
    pendingBooking.create(input, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'BOOKING_NOT_REPORTABLE',
  );

  const duplicateIssue = createBookingIssueService({
    bookings: {
      async findForCustomer() {
        return { _id: bookingId, managerId: 'manager-1', bookingStatus: 'completed' };
      },
    },
    issues: {
      async findActiveForBooking() { return createIssue(); },
    },
  });
  await assert.rejects(
    duplicateIssue.create(input, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'ACTIVE_BOOKING_ISSUE_EXISTS',
  );

  const duplicateRace = createBookingIssueService({
    bookings: {
      async findForCustomer() {
        return { _id: bookingId, managerId: 'manager-1', bookingStatus: 'completed' };
      },
    },
    issues: {
      async findActiveForBooking() { return null; },
      async create() {
        throw { code: 11000, keyPattern: { activeBookingId: 1 } };
      },
    },
  });
  await assert.rejects(
    duplicateRace.create(input, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'ACTIVE_BOOKING_ISSUE_EXISTS',
  );
});

test('customer lists and reads only their own issues and never receives internal notes', async () => {
  const service = createBookingIssueService({
    issues: {
      async listForCustomer(customerId, query) {
        assert.equal(customerId, 'customer-1');
        assert.deepEqual(query, { page: 2, limit: 5 });
        return {
          items: [createIssue({
            statusHistory: [{
              fromStatus: 'Open',
              toStatus: 'Under Review',
              changedBy: 'admin-1',
              changedByRole: 'admin',
              changedAt: new Date('2026-12-02T00:00:00.000Z'),
            }],
          })],
          pagination: { totalCount: 7, currentPage: 2, totalPages: 2, pageSize: 5 },
        };
      },
      async findForCustomer(id, customerId) {
        return id === issueId && customerId === 'customer-1' ? createIssue() : null;
      },
    },
    bookings: {},
  });

  const result = await service.listMine({ page: 2, limit: 5 }, 'customer-1');
  assert.equal(result.pagination.totalCount, 7);
  assert.equal(result.items[0].statusHistory[0].toStatus, 'Under Review');
  assert.equal(Object.hasOwn(result.items[0], 'adminNotes'), false);
  assert.equal((await service.getMineById(issueId, 'customer-1')).id, issueId);
  await assert.rejects(
    service.getMineById(issueId, 'customer-2'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_ISSUE_NOT_FOUND',
  );
});

test('admin status changes keep history, resolution data, and customer notifications in sync', async () => {
  let current = createIssue();
  const updates = [];
  const notifications = [];
  const service = createBookingIssueService({
    issues: {
      async findById() { return current; },
      async updateStatus(id, expectedStatus, update) {
        assert.equal(expectedStatus, current.status);
        updates.push([id, update]);
        const next = update.$set.status;
        const addedHistory = update.$push.statusHistory;
        current = {
          ...current,
          status: next,
          ...(update.$set.resolutionMessage
            ? { resolutionMessage: update.$set.resolutionMessage }
            : {}),
          ...(update.$set.resolvedBy ? { resolvedBy: update.$set.resolvedBy } : {}),
          ...(update.$set.resolvedAt ? { resolvedAt: update.$set.resolvedAt } : {}),
          statusHistory: [...current.statusHistory, addedHistory],
        };
        return current;
      },
    },
    notifications: {
      async notifyBookingIssueStatusChanged(issue) {
        notifications.push(issue.status);
      },
    },
    clock: () => new Date('2026-12-03T00:00:00.000Z'),
  });

  await service.updateStatus(issueId, { status: 'Under Review' }, 'admin-1');
  const resolved = await service.updateStatus(issueId, {
    status: 'Resolved',
    resolutionMessage: 'The missing menu items were delivered.',
  }, 'admin-1');

  assert.equal(updates[0][1].$set.activeBookingId, bookingId);
  assert.equal(updates[1][1].$set.resolvedBy, 'admin-1');
  assert.equal(updates[1][1].$unset.activeBookingId, 1);
  assert.equal(resolved.statusHistory.length, 2);
  assert.equal(resolved.resolutionMessage, 'The missing menu items were delivered.');
  assert.deepEqual(notifications, ['Under Review', 'Resolved']);
});

test('reopening a closed issue clears old resolution fields and reacquires the active slot', async () => {
  let current = createIssue({
    status: 'Resolved',
    resolutionMessage: 'The issue was fixed.',
    resolvedBy: 'admin-1',
    resolvedAt: new Date('2026-12-03T00:00:00.000Z'),
  });
  let capturedUpdate;
  const service = createBookingIssueService({
    issues: {
      async findById() { return current; },
      async updateStatus(_id, _expectedStatus, update) {
        capturedUpdate = update;
        current = {
          ...current,
          status: update.$set.status,
          ...(update.$set.activeBookingId
            ? { activeBookingId: update.$set.activeBookingId }
            : {}),
          ...(update.$unset.resolutionMessage ? { resolutionMessage: undefined } : {}),
          ...(update.$unset.resolvedBy ? { resolvedBy: undefined } : {}),
          ...(update.$unset.resolvedAt ? { resolvedAt: undefined } : {}),
          statusHistory: [...current.statusHistory, update.$push.statusHistory],
        };
        return current;
      },
    },
    bookings: {},
    notifications: {
      async notifyBookingIssueStatusChanged() {
        assert.fail('reopening to Open does not send a status notification');
      },
    },
    clock: () => new Date('2026-12-04T00:00:00.000Z'),
  });

  const reopened = await service.updateStatus(issueId, { status: 'Open' }, 'admin-2');
  assert.equal(capturedUpdate.$set.activeBookingId, bookingId);
  assert.equal(capturedUpdate.$unset.resolutionMessage, 1);
  assert.equal(reopened.status, 'Open');
  assert.equal(reopened.resolutionMessage, undefined);
  assert.equal(reopened.resolvedBy, undefined);
});

test('admin summary/list operations return counts and private issue details', async () => {
  const issue = createIssue();
  const service = createBookingIssueService({
    issues: {
      async summary() {
        return {
          totalIssues: 4,
          openIssues: 1,
          underReviewIssues: 1,
          resolvedIssues: 1,
          dismissedIssues: 1,
        };
      },
      async listForAdmin(query) {
        assert.equal(query.status, 'Open');
        assert.equal(query.type, 'Service Quality');
        assert.equal(query.search, 'missing');
        assert.equal(query.sort, 'created_asc');
        return {
          items: [issue],
          pagination: { totalCount: 1, currentPage: 2, totalPages: 1, pageSize: 10 },
        };
      },
    },
    bookings: {},
  });

  assert.deepEqual(await service.getSummary(), {
    totalIssues: 4,
    openIssues: 1,
    underReviewIssues: 1,
    resolvedIssues: 1,
    dismissedIssues: 1,
  });
  const result = await service.listForAdmin({
    page: 2,
    limit: 10,
    search: 'missing',
    status: 'Open',
    type: 'Service Quality',
    sort: 'created_asc',
  });
  assert.equal(result.items[0].adminNotes, 'Internal follow-up only.');
  assert.equal(result.pagination.currentPage, 2);
});

test('admin issue search escapes regex input and supports booking ID search', () => {
  const descriptionFilter = buildAdminIssueFilter({
    search: 'menu.*',
    status: 'Open',
    type: 'Service Quality',
  });
  assert.equal(descriptionFilter.status, 'Open');
  assert.equal(descriptionFilter.type, 'Service Quality');
  assert.equal(descriptionFilter.$or[0].description.$regex, 'menu\\.\\*');

  const bookingFilter = buildAdminIssueFilter({ search: bookingId });
  assert.ok(bookingFilter.$or.some(({ bookingId: id }) => (
    String(id) === bookingId
  )));
});
