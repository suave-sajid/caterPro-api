import assert from 'node:assert/strict';
import test from 'node:test';
import { parseConfig } from '../src/config/env.js';

test('config loads database, Better Auth, port, and CORS settings', () => {
  const config = parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    CORS_ORIGIN: 'http://localhost:5173,https://caterpro.example',
  });

  assert.equal(config.port, 3000);
  assert.equal(config.mongoUri, 'mongodb://127.0.0.1:27017/caterpro-test');
  assert.equal(config.betterAuthUrl, 'http://localhost:3000');
  assert.deepEqual(config.corsOrigins, [
    'http://localhost:5173',
    'https://caterpro.example',
  ]);
});

test('config accepts a configured Better Auth origin', () => {
  const config = parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    BETTER_AUTH_URL: 'https://auth.caterpro.example/',
  });

  assert.equal(config.betterAuthUrl, 'https://auth.caterpro.example');
});

test('config defaults CORS to the local frontend origin for credentialed requests', () => {
  const config = parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
  });

  assert.deepEqual(config.corsOrigins, ['http://localhost:3000']);
});

test('config rejects missing MongoDB URI and invalid CORS origins', () => {
  assert.throws(() => parseConfig({}), /MONGODB_URI/);
  assert.throws(() => parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    CORS_ORIGIN: 'https://caterpro.example/path',
  }), /CORS_ORIGIN/);
});
