import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthenticate } from '../src/middleware/authenticate.js';

test('session middleware verifies the Better Auth cookie and attaches only user identity', async () => {
  let receivedUrl;
  let receivedCookie;
  const authenticate = createAuthenticate({
    authUrl: 'https://auth.caterpro.example',
    async fetchSession(url, options) {
      receivedUrl = url;
      receivedCookie = options.headers.cookie;
      return new Response(JSON.stringify({
        session: { token: 'private-session-token' },
        user: { id: 'manager-1', role: 'Catering Manager' },
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const req = { get: () => 'better-auth.session_token=session-cookie' };
  let nextError;

  await authenticate(req, {}, (error) => {
    nextError = error;
  });

  assert.equal(receivedUrl, 'https://auth.caterpro.example/api/auth/get-session');
  assert.equal(receivedCookie, 'better-auth.session_token=session-cookie');
  assert.deepEqual(req.authUser, { id: 'manager-1', role: 'Catering Manager' });
  assert.equal(nextError, undefined);
});

test('session middleware rejects requests without cookies without contacting Better Auth', async () => {
  let fetchCalled = false;
  const authenticate = createAuthenticate({
    async fetchSession() {
      fetchCalled = true;
    },
  });
  const req = { get: () => undefined };
  let nextError;

  await authenticate(req, {}, (error) => {
    nextError = error;
  });

  assert.equal(fetchCalled, false);
  assert.equal(nextError.statusCode, 401);
  assert.equal(nextError.code, 'UNAUTHENTICATED');
});
