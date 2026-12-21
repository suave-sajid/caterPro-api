import assert from 'node:assert/strict';
import test from 'node:test';
import { createGeminiProvider } from '../src/modules/assistant/gemini.provider.js';

test('Gemini provider keeps its key in a backend request header and parses structured output', async () => {
  let request;
  const provider = createGeminiProvider({
    apiKey: 'server-only-key',
    model: 'gemini-test',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        async json() {
          return {
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    reply: 'Please share the event details.',
                    recommendedPackageIds: [],
                    menuSuggestions: [],
                  }),
                }],
              },
            }],
          };
        },
      };
    },
  });

  const result = await provider({
    messages: [{ role: 'user', content: 'Hello' }],
    eventDetails: {},
    catalog: [],
    platformFacts: 'Verified facts.',
  });

  assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
  assert.equal(request.options.headers['x-goog-api-key'], 'server-only-key');
  assert.equal(request.options.body.includes('server-only-key'), false);
  assert.deepEqual(result.recommendedPackageIds, []);
});

test('Gemini provider reports missing configuration and provider failures', async () => {
  await assert.rejects(
    createGeminiProvider({ apiKey: '' })({
      messages: [],
      eventDetails: {},
      catalog: [],
      platformFacts: '',
    }),
    (error) => error.statusCode === 503 && error.code === 'ASSISTANT_NOT_CONFIGURED',
  );

  const failedProvider = createGeminiProvider({
    apiKey: 'server-only-key',
    fetchImpl: async () => ({ ok: false, status: 429 }),
  });
  await assert.rejects(
    failedProvider({
      messages: [],
      eventDetails: {},
      catalog: [],
      platformFacts: '',
    }),
    (error) => error.statusCode === 503
      && error.code === 'ASSISTANT_PROVIDER_RATE_LIMITED',
  );
});

test('Gemini provider surfaces safe diagnostics for rejected credentials and model names', async () => {
  const invalidKeyProvider = createGeminiProvider({
    apiKey: 'server-only-key',
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      async json() {
        return {
          error: {
            status: 'PERMISSION_DENIED',
            message: 'A private provider message that must not be forwarded.',
          },
        };
      },
    }),
  });
  await assert.rejects(
    invalidKeyProvider({
      messages: [],
      eventDetails: {},
      catalog: [],
      platformFacts: '',
    }),
    (error) => error.statusCode === 502
      && error.code === 'ASSISTANT_PROVIDER_AUTH_ERROR'
      && error.details.upstreamStatus === 403
      && error.details.upstreamCode === 'PERMISSION_DENIED'
      && !error.message.includes('private provider message'),
  );
});
