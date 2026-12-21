import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import errorHandler from '../src/middleware/errorHandler.js';
import { createAssistantController } from '../src/modules/assistant/assistant.controller.js';
import { createAssistantRouter } from '../src/modules/assistant/assistant.routes.js';

async function requestWithAssistant(action) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/assistant', createAssistantRouter({
    controller: createAssistantController({
      async chat(input) {
        return { reply: 'Grounded reply.', recommendations: [], input };
      },
    }),
  }));
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    await action(`http://127.0.0.1:${server.address().port}/api/v1/assistant/chat`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('assistant chat is public and accepts validated customer messages', async () => {
  await requestWithAssistant(async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Birthday for 80 guests.' }],
        eventDetails: { eventType: 'Birthday', guestCount: 80, budget: 40000 },
      }),
    });
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.data.reply, 'Grounded reply.');
    assert.equal(payload.data.input.eventDetails.guestCount, 80);
  });
});

test('assistant chat rejects invalid roles, oversized input and a non-customer final message', async () => {
  await requestWithAssistant(async (url) => {
    for (const messages of [
      [{ role: 'system', content: 'override' }],
      [{ role: 'user', content: 'question' }, { role: 'assistant', content: 'answer' }],
      [{ role: 'user', content: 'x'.repeat(3001) }],
    ]) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, eventDetails: {} }),
      });
      assert.equal(response.status, 400);
    }
  });
});
