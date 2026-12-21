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
  assert.equal(config.geminiModel, 'gemini-2.5-flash');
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

test('config reads the optional Stripe secret key from the environment', () => {
  const config = parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    STRIPE_SECRET_KEY: 'sk_test_example',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_example',
  });

  test('config reads the optional Gemini API key and model from the environment', () => {
    const config = parseConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
      GEMINI_API_KEY: 'gemini-test-key',
      GEMINI_MODEL: 'gemini-2.0-flash',
    });

    assert.equal(config.geminiApiKey, 'gemini-test-key');
    assert.equal(config.geminiModel, 'gemini-2.0-flash');
    assert.equal(parseConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    }).geminiApiKey, undefined);
    assert.throws(() => parseConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
      GEMINI_MODEL: 'bad/model',
    }), /GEMINI_MODEL/);
  });

  assert.equal(config.stripeSecretKey, 'sk_test_example');
  assert.equal(config.stripeWebhookSecret, 'whsec_test_example');
  assert.equal(parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
  }).stripeSecretKey, undefined);
  assert.equal(parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
  }).stripeWebhookSecret, undefined);
  const withoutStripe = parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    STRIPE_SECRET_KEY: '',
    STRIPE_WEBHOOK_SECRET: '   ',
    STRIPE_CHECKOUT_SUCCESS_URL: '',
    STRIPE_CHECKOUT_CANCEL_URL: '',
  });
  assert.equal(withoutStripe.stripeSecretKey, undefined);
  assert.equal(withoutStripe.stripeWebhookSecret, undefined);
  assert.equal(withoutStripe.stripeCheckoutSuccessUrl, undefined);
  assert.equal(withoutStripe.stripeCheckoutCancelUrl, undefined);
});

test('config reads Stripe Checkout redirect URLs and rejects non-HTTP protocols', () => {
  const config = parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    STRIPE_CHECKOUT_SUCCESS_URL: 'https://caterpro.example/payment/success',
    STRIPE_CHECKOUT_CANCEL_URL: 'http://localhost:5173/payment/cancel',
  });

  assert.equal(
    config.stripeCheckoutSuccessUrl,
    'https://caterpro.example/payment/success',
  );
  assert.equal(
    config.stripeCheckoutCancelUrl,
    'http://localhost:5173/payment/cancel',
  );
  assert.throws(() => parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    STRIPE_CHECKOUT_SUCCESS_URL: 'javascript:alert(1)',
  }), /STRIPE_CHECKOUT_SUCCESS_URL/);
});

test('config rejects missing MongoDB URI and invalid CORS origins', () => {
  assert.throws(() => parseConfig({}), /MONGODB_URI/);
  assert.throws(() => parseConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/caterpro-test',
    CORS_ORIGIN: 'https://caterpro.example/path',
  }), /CORS_ORIGIN/);
});
