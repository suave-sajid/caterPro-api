import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import test from 'node:test';
import { createJwtAuthenticate } from '../src/middleware/authenticate.js';

async function withJwksServer(action) {
  const { publicKey, privateKey } = await generateKeyPair('EdDSA');
  const jwk = {
    ...await exportJWK(publicKey),
    alg: 'EdDSA',
    kid: 'caterpro-test-key',
    use: 'sig',
  };
  const app = express();
  app.get('/api/auth/jwks', (_req, res) => res.json({ keys: [jwk] }));
  const server = app.listen(0);
  await once(server, 'listening');
  const authUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    await action({ authUrl, privateKey });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function createToken(privateKey, authUrl, issuer = authUrl) {
  return new SignJWT({ id: 'customer-1', role: 'Customer' })
    .setProtectedHeader({ alg: 'EdDSA', kid: 'caterpro-test-key' })
    .setSubject('customer-1')
    .setIssuer(issuer)
    .setAudience(authUrl)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);
}

function authenticateRequest(authenticate, authorization) {
  const req = {
    get(name) {
      return name === 'authorization' ? authorization : undefined;
    },
  };
  return new Promise((resolve) => {
    authenticate(req, {}, (error) => resolve({ req, error }));
  });
}

test('booking JWT middleware validates Better Auth JWKS claims and attaches signed identity', async () => {
  await withJwksServer(async ({ authUrl, privateKey }) => {
    const token = await createToken(privateKey, authUrl);
    const authenticate = createJwtAuthenticate({
      authUrl,
      async resolveUser(id) {
        assert.equal(id, 'customer-1');
        return { role: 'Catering Manager', banned: false };
      },
    });
    const { req, error } = await authenticateRequest(authenticate, `Bearer ${token}`);

    assert.equal(error, undefined);
    assert.deepEqual(req.authUser, { id: 'customer-1', role: 'Catering Manager' });
  });
});

test('booking JWT middleware rejects missing tokens and tokens with an untrusted issuer', async () => {
  await withJwksServer(async ({ authUrl, privateKey }) => {
    const authenticate = createJwtAuthenticate({
      authUrl,
      async resolveUser() {
        return { role: 'Admin', banned: false };
      },
    });
    const missing = await authenticateRequest(authenticate, undefined);
    assert.equal(missing.error.statusCode, 401);
    assert.equal(missing.error.code, 'UNAUTHENTICATED');

    const wrongIssuer = await createToken(privateKey, authUrl, 'https://attacker.example');
    const invalid = await authenticateRequest(authenticate, `Bearer ${wrongIssuer}`);
    assert.equal(invalid.error.statusCode, 401);
    assert.equal(invalid.error.code, 'UNAUTHENTICATED');
  });
});

test('booking JWT middleware rejects users that are missing or deactivated', async () => {
  await withJwksServer(async ({ authUrl, privateKey }) => {
    const token = await createToken(privateKey, authUrl);
    for (const resolveUser of [
      async () => null,
      async () => ({ role: 'Catering Manager', banned: true }),
    ]) {
      const authenticate = createJwtAuthenticate({ authUrl, resolveUser });
      const { error } = await authenticateRequest(authenticate, `Bearer ${token}`);
      assert.equal(error.statusCode, 401);
      assert.equal(error.code, 'UNAUTHENTICATED');
    }
  });
});

test('booking JWT middleware reports user-store outages separately from invalid tokens', async () => {
  await withJwksServer(async ({ authUrl, privateKey }) => {
    const token = await createToken(privateKey, authUrl);
    const authenticate = createJwtAuthenticate({
      authUrl,
      async resolveUser() {
        throw new Error('user store unavailable');
      },
    });
    const { error } = await authenticateRequest(authenticate, `Bearer ${token}`);

    assert.equal(error.statusCode, 503);
    assert.equal(error.code, 'AUTHENTICATION_UNAVAILABLE');
  });
});
