import assert from 'node:assert/strict';
import test from 'node:test';
import { parseConfig } from '../src/config/env.js';

const validJwksConfig = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
  JWT_ALGORITHM: 'RS256',
  JWT_ISSUER: 'https://issuer.example',
  JWT_AUDIENCE: 'caterpro-api',
  JWT_JWKS_URL: 'https://issuer.example/.well-known/jwks.json',
};

test('JWT config accepts one trusted JWKS source and applies safe defaults', () => {
  const config = parseConfig(validJwksConfig);
  assert.equal(config.port, 3000);
  assert.equal(config.jwtRoleClaim, 'role');
  assert.equal(config.jwtAdminRole, 'admin');
  assert.equal(config.jwtManagerRole, 'catering_manager');
});

test('JWT config rejects missing or ambiguous verification sources', () => {
  const { JWT_JWKS_URL, ...withoutSource } = validJwksConfig;
  assert.throws(() => parseConfig(withoutSource), /exactly one JWT verification source/);
  assert.throws(() => parseConfig({
    ...validJwksConfig,
    JWT_PUBLIC_KEY: 'public key value',
  }), /exactly one JWT verification source/);
});

test('HS256 config requires a server-side secret of sufficient length', () => {
  assert.throws(() => parseConfig({
    ...validJwksConfig,
    JWT_ALGORITHM: 'HS256',
    JWT_JWKS_URL: undefined,
    JWT_SHARED_SECRET: 'too-short',
  }), /at least 32 characters/);

  const config = parseConfig({
    ...validJwksConfig,
    JWT_ALGORITHM: 'HS256',
    JWT_JWKS_URL: undefined,
    JWT_SHARED_SECRET: 'a-test-secret-that-is-at-least-thirty-two-characters',
  });
  assert.equal(config.jwtAlgorithm, 'HS256');
});
