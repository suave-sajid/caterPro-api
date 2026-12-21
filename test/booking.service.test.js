import assert from 'node:assert/strict';
import test from 'node:test';
import { createBookingService } from '../src/modules/bookings/booking.service.js';

const bookingId = '64b64c0f9f1f1f1f1f1f2222';
const packageId = '64b64c0f9f1f1f1f1f1f1111';
const categoryId = '64b64c0f9f1f1f1f1f1f3333';

function createHarness({
  bookingStatus = 'pending',
  eventDate = new Date(Date.now() + 86400000),
  packageStatus = 'published',
  activeCategory = true,
  notificationOverrides = {},
} = {}) {
  const calls = [];
  const notificationCalls = [];
  const booking = {
    _id: bookingId,
    customerId: 'customer-1',
    managerId: 'manager-1',
    packageId,
    eventDate,
    eventLocation: 'Community Hall',
    guestCount: 20,
    totalPrice: 850,
    specialRequests: '',
    bookingStatus,
    eventStatus: ['confirmed', 'completed'].includes(bookingStatus)
      ? bookingStatus
      : undefined,
    paymentStatus: bookingStatus === 'completed' ? 'due' : 'not_due',
  };
  const bookings = {
    async create(data) {
      calls.push(['create', data]);
      return { _id: bookingId, ...data };
    },
    async findForCustomer(id, customerId) {
      calls.push(['findForCustomer', id, customerId]);
      return id === bookingId && customerId === booking.customerId
        ? { ...booking }
        : null;
    },
    async findCustomerDetails(id, customerId) {
      calls.push(['findCustomerDetails', id, customerId]);
      return id === bookingId && customerId === booking.customerId
        ? { ...booking, package: { id: packageId, name: 'Buffet' } }
        : null;
    },
    async findForManager(id, managerId) {
      calls.push(['findForManager', id, managerId]);
      return id === bookingId && managerId === booking.managerId
        ? { ...booking }
        : null;
    },
    async listForCustomer(customerId, query) {
      calls.push(['listForCustomer', customerId, query]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async listUpcomingForCustomer(customerId, query) {
      calls.push(['listUpcomingForCustomer', customerId, query]);
      return [];
    },
    async listForManager(managerId, query) {
      calls.push(['listForManager', managerId, query]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async listAll(query) {
      calls.push(['listAll', query]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async listAdmin(query, customerIds) {
      calls.push(['listAdmin', query, customerIds]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async findForAdmin(id) {
      calls.push(['findForAdmin', id]);
      return id === bookingId ? { ...booking } : null;
    },
    async findAdminDetails(id) {
      calls.push(['findAdminDetails', id]);
      return id === bookingId ? { ...booking, customer: { id: 'customer-1' } } : null;
    },
    async findManagerDetails(id, managerId) {
      calls.push(['findManagerDetails', id, managerId]);
      return id === bookingId && managerId === booking.managerId
        ? {
          ...booking,
          customer: { id: 'customer-1', name: 'Taylor Example' },
          package: { id: packageId, name: 'Buffet', menuItems: [] },
        }
        : null;
    },
    async listManagerEvents(managerId, query, searchMatches) {
      calls.push(['listManagerEvents', managerId, query, searchMatches]);
      return { items: [], pagination: { currentPage: query.page } };
    },
    async findManagerEventDetails(id, managerId) {
      calls.push(['findManagerEventDetails', id, managerId]);
      return id === bookingId && managerId === booking.managerId
        ? {
          ...booking,
          customer: { id: 'customer-1', name: 'Taylor Example' },
          package: { id: packageId, name: 'Buffet', menuItems: [] },
        }
        : null;
    },
    async updateEventProgress(id, managerId, currentEventStatus, changes) {
      calls.push(['updateEventProgress', id, managerId, currentEventStatus, changes]);
      const currentStatus = booking.eventStatus ?? booking.bookingStatus;
      if (
        id !== bookingId
        || managerId !== booking.managerId
        || booking.bookingStatus !== 'confirmed'
        || currentStatus !== currentEventStatus
      ) return null;

      Object.assign(booking, changes);
      return { ...booking };
    },
    async updateStatus(id, ownership, statuses, changes) {
      calls.push(['updateStatus', id, ownership, statuses, changes]);
      if (
        id !== bookingId
        || (ownership.customerId && ownership.customerId !== booking.customerId)
        || (ownership.managerId && ownership.managerId !== booking.managerId)
        || !statuses.includes(booking.bookingStatus)
      ) return null;

      Object.assign(booking, changes);
      return { ...booking };
    },
    async cancelForCustomer(id, customerId, currentTime) {
      calls.push(['cancelForCustomer', id, customerId, currentTime]);
      if (
        id !== bookingId
        || customerId !== booking.customerId
        || !['pending', 'confirmed'].includes(booking.bookingStatus)
        || booking.paymentStatus === 'paid'
        || booking.eventDate <= currentTime
      ) return null;

      booking.bookingStatus = 'cancelled';
      return { ...booking };
    },
  };
  const packages = {
    async findById(id) {
      calls.push(['findPackage', id]);
      return id === packageId ? {
        _id: packageId,
        categoryId,
        managerId: 'manager-1',
        status: packageStatus,
        pricePerPerson: 42.5,
        minimumGuestCount: 15,
      } : null;
    },
  };
  const categories = {
    async findActiveById(id) {
      calls.push(['findCategory', id]);
      return activeCategory ? { _id: categoryId, isActive: true } : null;
    },
  };
  const notifications = {
    async notifyBookingSubmitted(data) {
      notificationCalls.push(['submitted', data]);
    },
    async notifyBookingConfirmed(data) {
      notificationCalls.push(['confirmed', data]);
    },
    async notifyBookingRejected(data) {
      notificationCalls.push(['rejected', data]);
    },
    async notifyBookingCancelled(data) {
      notificationCalls.push(['cancelled', data]);
    },
    async notifyEventProgressUpdated(data) {
      notificationCalls.push(['progress', data]);
    },
    ...notificationOverrides,
  };

  return {
    service: createBookingService({
      bookings,
      packages,
      categories,
      notifications,
      logger: { error() {} },
    }),
    calls,
    booking,
    notificationCalls,
  };
}

const bookingInput = {
  packageId,
  eventDate: new Date(Date.now() + 86400000),
  eventLocation: 'Community Hall',
  guestCount: 20,
  specialRequests: 'Vegetarian options, please.',
};

test('booking creation derives ownership, manager, and total price from trusted records', async () => {
  const { service, calls, notificationCalls } = createHarness();
  const result = await service.create({
    ...bookingInput,
    customerId: 'spoofed-customer',
    managerId: 'spoofed-manager',
    totalPrice: 1,
    bookingStatus: 'completed',
    paymentStatus: 'paid',
  }, 'customer-1');

  assert.equal(result.customerId, 'customer-1');
  assert.equal(result.managerId, 'manager-1');
  assert.equal(result.totalPrice, 850);
  assert.equal(result.bookingStatus, 'pending');
  assert.equal(result.paymentStatus, 'not_due');
  assert.deepEqual(calls.find(([name]) => name === 'create')[1], {
    customerId: 'customer-1',
    managerId: 'manager-1',
    packageId,
    eventDate: bookingInput.eventDate,
    eventLocation: bookingInput.eventLocation,
    guestCount: 20,
    totalPrice: 850,
    specialRequests: bookingInput.specialRequests,
    bookingStatus: 'pending',
    paymentStatus: 'not_due',
  });
  assert.deepEqual(notificationCalls.map(([type]) => type), ['submitted']);
  assert.equal(notificationCalls[0][1].customerId, 'customer-1');
});

test('notification persistence failures do not fail booking submission', async () => {
  const { service } = createHarness({
    notificationOverrides: {
      async notifyBookingSubmitted() {
        throw new Error('notification storage unavailable');
      },
    },
  });
  const booking = await service.create(bookingInput, 'customer-1');
  assert.equal(booking.bookingStatus, 'pending');
});

test('booking creation rejects unavailable packages, too few guests, and past event dates', async () => {
  const unavailable = createHarness({ packageStatus: 'archived' });
  await assert.rejects(
    unavailable.service.create(bookingInput, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'PACKAGE_UNAVAILABLE',
  );

  const inactiveCategory = createHarness({ activeCategory: false });
  await assert.rejects(
    inactiveCategory.service.create(bookingInput, 'customer-1'),
    (error) => error.code === 'PACKAGE_UNAVAILABLE',
  );

  const tooFewGuests = createHarness();
  await assert.rejects(
    tooFewGuests.service.create({ ...bookingInput, guestCount: 14 }, 'customer-1'),
    (error) => error.statusCode === 400 && error.code === 'MINIMUM_GUEST_COUNT_NOT_MET',
  );

  const pastDate = createHarness();
  await assert.rejects(
    pastDate.service.create({ ...bookingInput, eventDate: new Date(Date.now() - 1000) }, 'customer-1'),
    (error) => error.statusCode === 400 && error.code === 'INVALID_EVENT_DATE',
  );
});

test('customer reads and cancellations are scoped and notify business recipients', async () => {
  const { service, calls, notificationCalls } = createHarness();
  await service.listMine({ page: 2, limit: 5 }, 'customer-1');
  await service.getMineById(bookingId, 'customer-1');
  await service.listUpcomingMine({ limit: 3 }, 'customer-1');
  await service.cancel(bookingId, 'customer-1');

  assert.deepEqual(
    calls.find(([name]) => name === 'listForCustomer').slice(1),
    ['customer-1', { page: 2, limit: 5 }],
  );
  assert.deepEqual(
    calls.find(([name]) => name === 'findCustomerDetails').slice(1),
    [bookingId, 'customer-1'],
  );
  assert.deepEqual(
    calls.find(([name]) => name === 'listUpcomingForCustomer').slice(1),
    ['customer-1', { limit: 3 }],
  );
  assert.equal(calls.find(([name]) => name === 'cancelForCustomer')[2], 'customer-1');
  assert.equal(calls.find(([name]) => name === 'cancelForCustomer')[3] instanceof Date, true);
  assert.deepEqual(notificationCalls.map(([type]) => type), ['cancelled']);

  await assert.rejects(
    service.getMineById(bookingId, 'customer-2'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );
});

test('customers cannot cancel paid, completed, expired, or already-cancelled bookings', async () => {
  const paid = createHarness({ bookingStatus: 'confirmed' });
  paid.booking.paymentStatus = 'paid';
  await assert.rejects(
    paid.service.cancel(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
  );
  assert.equal(paid.calls.some(([name]) => name === 'cancelForCustomer'), false);

  for (const bookingStatus of ['completed', 'cancelled', 'rejected']) {
    const invalid = createHarness({ bookingStatus });
    await assert.rejects(
      invalid.service.cancel(bookingId, 'customer-1'),
      (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
    );
    assert.equal(invalid.calls.some(([name]) => name === 'cancelForCustomer'), false);
  }

  const expired = createHarness({
    eventDate: new Date(Date.now() - 1000),
  });
  await assert.rejects(
    expired.service.cancel(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
  );
  assert.equal(expired.calls.some(([name]) => name === 'cancelForCustomer'), false);

  const repeated = createHarness();
  await repeated.service.cancel(bookingId, 'customer-1');
  await assert.rejects(
    repeated.service.cancel(bookingId, 'customer-1'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
  );
});

test('only pending bookings can be confirmed or rejected; completion makes payment due', async () => {
  const { service, calls, notificationCalls } = createHarness();
  await service.confirm(bookingId, 'manager-1');
  assert.deepEqual(calls.at(-1)[4], {
    bookingStatus: 'confirmed',
    eventStatus: 'confirmed',
  });

  await service.updateEventProgress(bookingId, 'manager-1', 'preparation');
  assert.deepEqual(calls.at(-1)[4], { eventStatus: 'preparation' });
  assert.equal(calls.at(-1)[4].paymentStatus, undefined);
  await service.updateEventProgress(bookingId, 'manager-1', 'in_progress');
  assert.deepEqual(calls.at(-1)[4], { eventStatus: 'in_progress' });

  await service.complete(bookingId, 'manager-1');
  assert.deepEqual(calls.at(-1)[4], {
    eventStatus: 'completed',
    bookingStatus: 'completed',
    paymentStatus: 'due',
  });
  assert.equal(calls.at(-1)[0], 'updateEventProgress');
  assert.equal(calls.at(-1)[3], 'in_progress');

  const pending = createHarness();
  await pending.service.reject(bookingId, 'manager-1');
  assert.equal(pending.calls.at(-1)[4].bookingStatus, 'rejected');
  assert.deepEqual(notificationCalls.map(([type]) => type), [
    'confirmed',
    'progress',
    'progress',
    'progress',
  ]);
  assert.deepEqual(pending.notificationCalls.map(([type]) => type), ['rejected']);

  await assert.rejects(
    pending.service.confirm(bookingId, 'manager-1'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
  );
  await assert.rejects(
    service.complete(bookingId, 'manager-1'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
  );
});

test('manager event transitions must follow the configured order and remain owner-scoped', async () => {
  const { service, calls, booking } = createHarness({ bookingStatus: 'confirmed' });

  await assert.rejects(
    service.updateEventProgress(bookingId, 'manager-1', 'in_progress'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
  );
  assert.equal(calls.some(([name]) => name === 'updateEventProgress'), false);

  await service.updateEventProgress(bookingId, 'manager-1', 'preparation');
  await assert.rejects(
    service.updateEventProgress(bookingId, 'manager-1', 'preparation'),
    (error) => error.statusCode === 409 && error.code === 'INVALID_BOOKING_TRANSITION',
  );
  assert.equal(booking.bookingStatus, 'confirmed');
  assert.equal(booking.paymentStatus, 'not_due');

  await assert.rejects(
    service.updateEventProgress(bookingId, 'manager-2', 'in_progress'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );
});

test('a manager cannot transition a booking assigned to another manager', async () => {
  const { service, calls } = createHarness();

  await assert.rejects(
    service.confirm(bookingId, 'manager-2'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );
  assert.equal(calls.some(([name]) => name === 'updateStatus'), false);
});

test('managers and admins receive listings scoped to their authorization', async () => {
  const { service, calls } = createHarness();
  await service.listReceived({ page: 1, limit: 20 }, 'manager-1');
  await service.listAll({ page: 2, limit: 10 });

  assert.deepEqual(calls.find(([name]) => name === 'listForManager').slice(1), [
    'manager-1',
    { page: 1, limit: 20 },
  ]);
  assert.deepEqual(calls.find(([name]) => name === 'listAll')[1], { page: 2, limit: 10 });
});

test('manager booking search filters customer names and preserves manager scope', async () => {
  const calls = [];
  const service = createBookingService({
    bookings: {
      async listForManager(managerId, filters) {
        calls.push(['listForManager', managerId, filters]);
        return { items: [], pagination: { currentPage: filters.page } };
      },
    },
    users: {
      async findCustomerIdsByName(name) {
        calls.push(['findCustomerIdsByName', name]);
        return ['customer-1'];
      },
    },
  });
  const query = {
    page: 2,
    limit: 10,
    search: 'Taylor',
    bookingStatus: 'pending',
    eventDateFrom: new Date('2027-01-01T00:00:00.000Z'),
  };

  await service.listReceived(query, 'manager-1');
  assert.deepEqual(calls, [
    ['findCustomerIdsByName', 'Taylor'],
    ['listForManager', 'manager-1', { ...query, customerIds: ['customer-1'] }],
  ]);
});

test('manager booking details include parsed event details and reject other managers', async () => {
  const { service, calls } = createHarness();
  const result = await service.getReceivedById(bookingId, 'manager-1');
  assert.equal(result.customer.name, 'Taylor Example');
  assert.equal(result.eventType, 'Not specified');
  assert.equal(result.pricePerPerson, 42.5);
  assert.deepEqual(calls.find(([name]) => name === 'findManagerDetails'), [
    'findManagerDetails',
    bookingId,
    'manager-1',
  ]);

  await assert.rejects(
    service.getReceivedById(bookingId, 'manager-2'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );
});

test('manager booking details separate event type from special requirements', async () => {
  const { service } = createHarness();
  const serviceWithEvent = createBookingService({
    bookings: {
      async findManagerDetails() {
        return {
          id: bookingId,
          guestCount: 20,
          totalPrice: 850,
          specialRequests: 'Event type: Wedding\n\nVegetarian options, please.',
        };
      },
    },
  });
  const result = await serviceWithEvent.getReceivedById(bookingId, 'manager-1');
  assert.equal(result.eventType, 'Wedding');
  assert.equal(result.specialRequirements, 'Vegetarian options, please.');
  assert.equal(result.pricePerPerson, 42.5);
});

test('manager event list searches customer and package records and returns scoped events', async () => {
  const calls = [];
  const service = createBookingService({
    bookings: {
      async listManagerEvents(managerId, query, searchMatches) {
        calls.push(['listManagerEvents', managerId, query, searchMatches]);
        return {
          items: [{
            id: bookingId,
            guestCount: 20,
            totalPrice: 850,
            specialRequests: 'Event type: Wedding\n\nVegetarian options.',
            bookingStatus: 'confirmed',
            eventStatus: 'preparation',
          }],
          pagination: { currentPage: query.page },
        };
      },
    },
    users: {
      async findCustomerIdsByName(search) {
        calls.push(['findCustomerIdsByName', search]);
        return ['customer-1'];
      },
    },
    packages: {
      async findIdsBySearch(search) {
        calls.push(['findIdsBySearch', search]);
        return [packageId];
      },
    },
  });
  const query = {
    page: 2,
    limit: 10,
    search: 'Wedding',
    eventStatus: 'preparation',
    eventDateFrom: new Date('2027-01-01T00:00:00.000Z'),
  };

  const result = await service.listEvents(query, 'manager-1');
  assert.equal(result.items[0].eventType, 'Wedding');
  assert.equal(result.items[0].eventStatus, 'preparation');
  assert.equal(result.items[0].specialRequirements, 'Vegetarian options.');
  assert.deepEqual(calls, [
    ['findCustomerIdsByName', 'Wedding'],
    ['findIdsBySearch', 'Wedding'],
    ['listManagerEvents', 'manager-1', query, {
      customerIds: ['customer-1'],
      packageIds: [packageId],
      search: 'Wedding',
    }],
  ]);
});

test('manager event details are scoped and include the stored event status', async () => {
  const { service, calls } = createHarness({ bookingStatus: 'confirmed' });
  const event = await service.getEventById(bookingId, 'manager-1');
  assert.equal(event.eventStatus, 'confirmed');
  assert.equal(event.package.name, 'Buffet');
  assert.deepEqual(calls.find(([name]) => name === 'findManagerEventDetails'), [
    'findManagerEventDetails',
    bookingId,
    'manager-1',
  ]);

  await assert.rejects(
    service.getEventById(bookingId, 'manager-2'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );
});

test('admin booking search resolves customer names and preserves all filters', async () => {
  const { calls } = createHarness();
  const service = createBookingService({
    bookings: {
      async listAdmin(filters, customerIds) {
        calls.push(['listAdmin', filters, customerIds]);
        return { items: [], pagination: { currentPage: filters.page } };
      },
    },
    users: {
      async findCustomerIdsByName(name) {
        calls.push(['findCustomerIdsByName', name]);
        return ['customer-1', 'customer-2'];
      },
    },
  });
  const query = {
    page: 2,
    limit: 10,
    managerId: 'manager-1',
    eventDateFrom: new Date('2027-01-01T00:00:00.000Z'),
    eventDateTo: new Date('2027-12-31T23:59:59.999Z'),
    bookingStatus: 'completed',
    paymentStatus: 'due',
    customerName: 'Taylor',
  };

  await service.listAdmin(query);
  assert.deepEqual(calls.filter(([name]) => name === 'findCustomerIdsByName')[0], [
    'findCustomerIdsByName',
    'Taylor',
  ]);
  assert.deepEqual(calls.filter(([name]) => name === 'listAdmin')[0].slice(1), [
    query,
    ['customer-1', 'customer-2'],
  ]);
});

test('admin booking details use the enriched repository record and return not found safely', async () => {
  const { service, calls } = createHarness();

  assert.equal((await service.getAdminById(bookingId)).customer.id, 'customer-1');
  assert.deepEqual(calls.find(([name]) => name === 'findAdminDetails'), [
    'findAdminDetails',
    bookingId,
  ]);
  await assert.rejects(
    service.getAdminById('64b64c0f9f1f1f1f1f1f9999'),
    (error) => error.statusCode === 404 && error.code === 'BOOKING_NOT_FOUND',
  );
});

test('admin booking search resolves customer, manager, package, and booking ID matches', async () => {
  const calls = [];
  const query = { page: 1, limit: 20, search: 'Taylor' };
  const participants = {
    customerIds: ['customer-1'],
    managerIds: ['manager-1'],
  };
  const packageIds = [packageId];
  const service = createBookingService({
    bookings: {
      async listAdmin(filters, matches) {
        calls.push(['listAdmin', filters, matches]);
        return { items: [], pagination: { currentPage: filters.page } };
      },
    },
    users: {
      async findBookingParticipantIdsBySearch(search) {
        calls.push(['participants', search]);
        return participants;
      },
    },
    packages: {
      async findIdsBySearch(search) {
        calls.push(['packages', search]);
        return packageIds;
      },
    },
  });

  await service.listAdmin(query);
  assert.deepEqual(calls, [
    ['participants', 'Taylor'],
    ['packages', 'Taylor'],
    ['listAdmin', query, {
      ...participants,
      packageIds,
      bookingId: 'Taylor',
    }],
  ]);
});
