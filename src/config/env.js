import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const optionalNonEmptyString = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().trim().min(1).optional(),
);
const optionalHttpUrl = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().trim().url()
    .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol))
    .optional(),
);

const envSchema = z.object({
  MONGODB_URI: z.string().trim().min(1),
  STRIPE_SECRET_KEY: optionalNonEmptyString,
  STRIPE_WEBHOOK_SECRET: optionalNonEmptyString,
  STRIPE_CHECKOUT_SUCCESS_URL: optionalHttpUrl,
  STRIPE_CHECKOUT_CANCEL_URL: optionalHttpUrl,
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL: z.string().trim().min(1).regex(/^[A-Za-z0-9._-]+$/).default('gemini-2.5-flash'),
  BETTER_AUTH_URL: optionalHttpUrl,
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: optionalNonEmptyString,
  NODE_ENV: z.string().optional(),
  VERCEL_ENV: z.string().optional(),
}).superRefine((env, context) => {
  const isProduction = env.VERCEL_ENV
    ? env.VERCEL_ENV === 'production'
    : env.NODE_ENV === 'production';

  if (isProduction) {
    const requiredProductionSettings = [
      ['BETTER_AUTH_URL', env.BETTER_AUTH_URL],
      ['CORS_ORIGIN', env.CORS_ORIGIN],
      ['STRIPE_SECRET_KEY', env.STRIPE_SECRET_KEY],
      ['STRIPE_WEBHOOK_SECRET', env.STRIPE_WEBHOOK_SECRET],
      ['STRIPE_CHECKOUT_SUCCESS_URL', env.STRIPE_CHECKOUT_SUCCESS_URL],
      ['STRIPE_CHECKOUT_CANCEL_URL', env.STRIPE_CHECKOUT_CANCEL_URL],
    ];

    for (const [name, value] of requiredProductionSettings) {
      if (!value) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'Required in production.',
        });
      }
    }

    if (
      env.BETTER_AUTH_URL &&
      new URL(env.BETTER_AUTH_URL).protocol !== 'https:'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['BETTER_AUTH_URL'],
        message: 'Must use HTTPS in production.',
      });
    }

    for (const [name, value] of [
      ['STRIPE_CHECKOUT_SUCCESS_URL', env.STRIPE_CHECKOUT_SUCCESS_URL],
      ['STRIPE_CHECKOUT_CANCEL_URL', env.STRIPE_CHECKOUT_CANCEL_URL],
    ]) {
      if (value && new URL(value).protocol !== 'https:') {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'Must use HTTPS in production.',
        });
      }
    }
  }

  if (env.CORS_ORIGIN) {
    if (env.CORS_ORIGIN === '*') {
      if (isProduction) {
        context.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'Wildcard CORS is not allowed in production.',
        });
      }
    } else {
      const origins = env.CORS_ORIGIN.split(',');
      if (origins.some((origin) => {
        try {
          const parsed = new URL(origin.trim());
          return !['http:', 'https:'].includes(parsed.protocol) ||
            parsed.origin !== origin.trim() ||
            (isProduction && parsed.protocol !== 'https:');
        } catch {
          return true;
        }
      })) {
        context.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: isProduction
            ? 'Use comma-separated HTTPS origins without paths; wildcard CORS is not allowed in production.'
            : 'Use comma-separated origins without paths, or *.',
        });
      }
    }
  }
});

export function parseConfig(source) {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const env = result.data;
  const corsOrigin = env.CORS_ORIGIN || 'http://localhost:3000';
  const corsOrigins = corsOrigin === '*'
    ? '*'
    : corsOrigin.split(',').map((origin) => origin.trim());

  return {
    port: env.PORT,
    mongoUri: env.MONGODB_URI,
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    stripeCheckoutSuccessUrl: env.STRIPE_CHECKOUT_SUCCESS_URL,
    stripeCheckoutCancelUrl: env.STRIPE_CHECKOUT_CANCEL_URL,
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.GEMINI_MODEL,
    betterAuthUrl: new URL(env.BETTER_AUTH_URL || 'http://localhost:3000').origin,
    corsOrigins,
  };
}

export default parseConfig(process.env);
