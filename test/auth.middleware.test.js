import assert from 'node:assert/strict';
import test from 'node:test';
import { SignJWT } from 'jose';
import {
  createAuthenticate,
  createOptionalAuthenticate,
  requireRole,
  verifyBearerToken,
} from '../src/middleware/auth.js';

const signingKey = new TextEncoder().encode(process.env.JWT_SHARED_SECRET);

async function createToken(claims = {}) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(process.env.JWT_ISSUER)
    .setAudience(process.env.JWT_AUDIENCE)
    .setSubject('user-123')
    .setExpirationTime('2m')
    .sign(signingKey);
}

function requestWithAuthorization(value) {
  return {
    get(name) {
      return name.toLowerCase() === 'authorization' ? value : undefined;
    },
  };
}

function invoke(middleware, req) {
  return new Promise((resolve, reject) => {
    Promise.resolve(middleware(req, {}, (error) => resolve(error || null)))
      .catch(reject);
  });
}

test('JWT verification enforces signature, issuer, audience, and expiration', async () => {
  const token = await createToken({ role: 'admin' });
  const payload = await verifyBearerToken(token);
  assert.equal(payload.sub, 'user-123');
  assert.equal(payload.role, 'admin');

  const wrongAudience = await new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(process.env.JWT_ISSUER)
    .setAudience('another-api')
    .setSubject('user-123')
    .setExpirationTime('2m')
    .sign(signingKey);
  await assert.rejects(verifyBearerToken(wrongAudience));
});

test('authenticate reads a Bearer token and attaches trusted claims', async () => {
  const token = await createToken({ role: 'catering_manager' });
  const req = requestWithAuthorization(`Bearer ${token}`);
  const error = await invoke(createAuthenticate(), req);

  assert.equal(error, null);
  assert.deepEqual(req.auth, { userId: 'user-123', role: 'catering_manager' });
});

test('authentication rejects missing and invalid tokens', async () => {
  const missingError = await invoke(
    createAuthenticate(),
    requestWithAuthorization(undefined),
  );
  assert.equal(missingError.statusCode, 401);

  const invalidError = await invoke(
    createAuthenticate(async () => {
      const error = new Error('invalid token');
      error.code = 'ERR_JWT_INVALID';
      throw error;
    }),
    requestWithAuthorization('Bearer invalid'),
  );
  assert.equal(invalidError.statusCode, 401);
});

test('authentication distinguishes invalid JWTs from unavailable JWKS', async () => {
  const invalidAlgorithm = new Error('Unsupported signing algorithm.');
  invalidAlgorithm.code = 'ERR_JOSE_ALG_NOT_ALLOWED';
  const invalidError = await invoke(
    createAuthenticate(async () => { throw invalidAlgorithm; }),
    requestWithAuthorization('Bearer token'),
  );
  assert.equal(invalidError.statusCode, 401);

  const unavailableJwks = new Error('JWKS request timed out.');
  unavailableJwks.code = 'ERR_JWKS_TIMEOUT';
  const serviceError = await invoke(
    createAuthenticate(async () => { throw unavailableJwks; }),
    requestWithAuthorization('Bearer token'),
  );
  assert.equal(serviceError.statusCode, 503);
});

test('optional authentication permits public requests without a token', async () => {
  const req = requestWithAuthorization(undefined);
  const error = await invoke(createOptionalAuthenticate(), req);
  assert.equal(error, null);
  assert.equal(req.auth, undefined);
});

test('role authorization supports configured role values and denies other roles', async () => {
  let error = await invoke(requireRole('admin'), { auth: { role: ['admin'] } });
  assert.equal(error, null);

  error = await invoke(requireRole('admin'), { auth: { role: 'customer' } });
  assert.equal(error.statusCode, 403);
});
