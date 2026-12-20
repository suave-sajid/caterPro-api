import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  MONGODB_URI: z.string().trim().min(1),
  STRIPE_SECRET_KEY: z.string().trim().min(1).optional(),
  STRIPE_CHECKOUT_SUCCESS_URL: z.string().trim().url()
    .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol))
    .optional(),
  STRIPE_CHECKOUT_CANCEL_URL: z.string().trim().url()
    .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol))
    .optional(),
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
    stripeCheckoutSuccessUrl: env.STRIPE_CHECKOUT_SUCCESS_URL,
    stripeCheckoutCancelUrl: env.STRIPE_CHECKOUT_CANCEL_URL,
    betterAuthUrl: new URL(env.BETTER_AUTH_URL).origin,
    corsOrigins,
  };
}

export default parseConfig(process.env);
