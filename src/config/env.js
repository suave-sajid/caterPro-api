import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  MONGODB_URI: z.string().trim().min(1),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().trim().default('*'),
  JWT_ALGORITHM: z.enum(['HS256', 'RS256', 'ES256']),
  JWT_ISSUER: z.string().trim().min(1),
  JWT_AUDIENCE: z.string().trim().min(1),
  JWT_ROLE_CLAIM: z.string().trim().min(1).default('role'),
  JWT_ADMIN_ROLE: z.string().trim().min(1).default('admin'),
  JWT_MANAGER_ROLE: z.string().trim().min(1).default('catering_manager'),
  JWT_JWKS_URL: z.string().url().optional(),
  JWT_PUBLIC_KEY: z.string().trim().min(1).optional(),
  JWT_SHARED_SECRET: z.string().min(32, 'JWT_SHARED_SECRET must be at least 32 characters.').optional(),
}).superRefine((env, context) => {
  const sources = [
    env.JWT_JWKS_URL && 'jwks',
    env.JWT_PUBLIC_KEY && 'public-key',
    env.JWT_SHARED_SECRET && 'shared-secret',
  ].filter(Boolean);

  if (sources.length !== 1) {
    context.addIssue({
      code: 'custom',
      path: ['JWT_JWKS_URL'],
      message: 'Configure exactly one JWT verification source.',
    });
  }

  if (env.JWT_ALGORITHM === 'HS256' && !env.JWT_SHARED_SECRET) {
    context.addIssue({
      code: 'custom',
      path: ['JWT_SHARED_SECRET'],
      message: 'HS256 requires JWT_SHARED_SECRET.',
    });
  }

  if (env.JWT_ALGORITHM !== 'HS256' && env.JWT_SHARED_SECRET) {
    context.addIssue({
      code: 'custom',
      path: ['JWT_SHARED_SECRET'],
      message: 'JWT_SHARED_SECRET is only valid with HS256.',
    });
  }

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

  if (
    env.JWT_JWKS_URL
    && !['http:', 'https:'].includes(new URL(env.JWT_JWKS_URL).protocol)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['JWT_JWKS_URL'],
      message: 'JWT_JWKS_URL must use HTTP or HTTPS.',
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
    corsOrigins,
    jwtAlgorithm: env.JWT_ALGORITHM,
    jwtIssuer: env.JWT_ISSUER,
    jwtAudience: env.JWT_AUDIENCE,
    jwtRoleClaim: env.JWT_ROLE_CLAIM,
    jwtAdminRole: env.JWT_ADMIN_ROLE,
    jwtManagerRole: env.JWT_MANAGER_ROLE,
    jwtJwksUrl: env.JWT_JWKS_URL,
    jwtPublicKey: env.JWT_PUBLIC_KEY,
    jwtSharedSecret: env.JWT_SHARED_SECRET,
  };
}

export default parseConfig(process.env);
