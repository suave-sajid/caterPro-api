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
  BETTER_AUTH_URL: z.string().trim().url()
    .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol))
    .default('http://localhost:3000'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().trim().default('http://localhost:3000'),
}).superRefine((env, context) => {
  if (
    env.CORS_ORIGIN !== '*'
    && env.CORS_ORIGIN.split(',').some((origin) => {
      try {
        const parsed = new URL(origin.trim());
        return !['http:', 'https:'].includes(parsed.protocol)
          || parsed.origin !== origin.trim();
      } catch {
        return true;
      }
    })
  ) {
    context.addIssue({
      code: 'custom',
      path: ['CORS_ORIGIN'],
      message: 'Use comma-separated origins without paths, or *.',
    });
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
  const corsOrigins = env.CORS_ORIGIN === '*'
    ? '*'
    : env.CORS_ORIGIN.split(',').map((origin) => origin.trim());

  return {
    port: env.PORT,
    mongoUri: env.MONGODB_URI,
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    stripeCheckoutSuccessUrl: env.STRIPE_CHECKOUT_SUCCESS_URL,
    stripeCheckoutCancelUrl: env.STRIPE_CHECKOUT_CANCEL_URL,
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.GEMINI_MODEL,
    betterAuthUrl: new URL(env.BETTER_AUTH_URL).origin,
    corsOrigins,
  };
}

export default parseConfig(process.env);
