import assert from 'node:assert/strict';
import test from 'node:test';
import { createAssistantService } from '../src/modules/assistant/assistant.service.js';

const packageId = 'package-1';
const menuItemId = 'menu-1';

function createHarness({
  candidates = [{
    _id: packageId,
    name: 'Birthday Buffet',
    description: 'A popular menu for birthdays and family gatherings.',
    additionalInformation: '',
    categoryId: 'category-1',
    pricePerPerson: 500,
    minimumGuestCount: 20,
    menuItems: [{
      _id: menuItemId,
      name: 'Vegetable pulao',
      foodCategory: 'Main',
      description: 'A fragrant rice dish.',
    }],
  }],
  generated = {
    reply: 'This option fits your guest count and stated preferences.',
    recommendedPackageIds: [packageId, 'invented-package'],
    menuSuggestions: [
      { packageId, menuItemIds: [menuItemId, 'invented-menu-item'] },
      { packageId: 'invented-package', menuItemIds: ['invented-menu-item'] },
    ],
  },
} = {}) {
  const calls = [];
  return {
    calls,
    service: createAssistantService({
      categories: {
        async findActive() {
          return [{ _id: 'category-1', name: 'Buffet' }];
        },
      },
      packages: {
        async listAssistantCandidates(query) {
          calls.push(query);
          return candidates;
        },
      },
      async generateResponse(input) {
        calls.push(input);
        return generated;
      },
    }),
  };
}

test('assistant uses active packages, validates model IDs and computes totals from stored prices', async () => {
  const { calls, service } = createHarness();
  const result = await service.chat({
    messages: [{ role: 'user', content: 'Birthday for 80 guests' }],
    eventDetails: { eventType: 'Birthday', guestCount: 80, budget: 40000 },
  });

  assert.deepEqual(calls[0], {
    activeCategoryIds: ['category-1'],
    guestCount: 80,
    budget: 40000,
  });
  assert.deepEqual(result.recommendations, [{
    id: packageId,
    name: 'Birthday Buffet',
    description: 'A popular menu for birthdays and family gatherings.',
    pricePerPerson: 500,
    minimumGuestCount: 20,
    estimatedTotal: 40000,
    menuItems: [{
      id: menuItemId,
      name: 'Vegetable pulao',
      foodCategory: 'Main',
    }],
  }]);
  assert.match(calls[1].platformFacts, /payment becomes due after the event is completed/i);
});

test('assistant does not invent totals when guest count is unknown', async () => {
  const { service } = createHarness();
  const result = await service.chat({
    messages: [{ role: 'user', content: 'What is in this package?' }],
    eventDetails: {},
  });

  assert.equal(result.recommendations[0].estimatedTotal, null);
});

test('assistant rejects provider text that states an unverified package amount', async () => {
  const { service } = createHarness({
    generated: {
      reply: 'The package costs 999 BDT per guest.',
      recommendedPackageIds: [packageId],
      menuSuggestions: [],
    },
  });

  await assert.rejects(
    service.chat({
      messages: [{ role: 'user', content: 'How much?' }],
      eventDetails: {},
    }),
    (error) => error.code === 'ASSISTANT_INVALID_RESPONSE',
  );
});

test('assistant returns no package recommendations when the live catalog has no eligible package', async () => {
  const { service } = createHarness({
    candidates: [],
    generated: {
      reply: 'I could not find a listed package that fits those details.',
      recommendedPackageIds: [packageId],
      menuSuggestions: [],
    },
  });

  const result = await service.chat({
    messages: [{ role: 'user', content: 'Find a package for my event.' }],
    eventDetails: { guestCount: 80, budget: 100 },
  });
  assert.deepEqual(result.recommendations, []);
});

test('assistant rejects malformed model output', async () => {
  const { service } = createHarness({ generated: { reply: 'No structured data' } });

  await assert.rejects(
    service.chat({
      messages: [{ role: 'user', content: 'Recommend a package.' }],
      eventDetails: {},
    }),
    (error) => error.code === 'ASSISTANT_INVALID_RESPONSE',
  );
});
