import {
  createRemoteJWKSet,
  importSPKI,
  jwtVerify,
} from 'jose';
import AppError from '../utils/AppError.js';
import config from '../config/env.js';

const remoteJwks = config.jwtJwksUrl
  ? createRemoteJWKSet(new URL(config.jwtJwksUrl))
  : null;
let staticVerificationKey;

async function getVerificationKey() {
  if (remoteJwks) {
    return remoteJwks;
  }

  if (config.jwtSharedSecret) {
    return new TextEncoder().encode(config.jwtSharedSecret);
  }

  if (!staticVerificationKey) {
    const pem = config.jwtPublicKey.replace(/\\n/g, '\n');
    staticVerificationKey = importSPKI(pem, config.jwtAlgorithm);
  }

  return staticVerificationKey;
}

export async function initializeJwtVerification() {
  if (config.jwtPublicKey) {
    await getVerificationKey();
  }
}

export async function verifyBearerToken(token) {
  const { payload } = await jwtVerify(token, await getVerificationKey(), {
    algorithms: [config.jwtAlgorithm],
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
    requiredClaims: ['exp'],
  });

  return payload;
}

export function createAuthenticate(verifyToken = verifyBearerToken) {
  return async function authenticate(req, res, next) {
    const authorization = req.get('authorization') || '';
    const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);

    if (!match) {
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    if (match[1].length > 8192) {
      return next(new AppError('Bearer token is invalid.', 401, 'INVALID_TOKEN'));
    }

    try {
      const payload = await verifyToken(match[1]);
      const userId = payload.sub;
      const role = payload[config.jwtRoleClaim];

      if (typeof userId !== 'string' || userId.length === 0) {
        return next(new AppError('Bearer token is invalid.', 401, 'INVALID_TOKEN'));
      }

      req.auth = {
        userId,
        role,
      };
      return next();
    } catch (error) {
      if (config.jwtJwksUrl && error instanceof TypeError) {
        return next(new AppError('Token verification is temporarily unavailable.', 503, 'AUTH_UNAVAILABLE'));
      }

      if (
        (error.code?.startsWith('ERR_JWKS_') && error.code !== 'ERR_JWKS_NO_MATCHING_KEY')
        || error.code?.startsWith('ERR_JWK_')
      ) {
        return next(new AppError('Token verification is temporarily unavailable.', 503, 'AUTH_UNAVAILABLE'));
      }

      if (
        error.code?.startsWith('ERR_JOSE_')
        || error.code?.startsWith('ERR_JWT_')
        || error.code?.startsWith('ERR_JWS_')
        || error.code === 'ERR_JWKS_NO_MATCHING_KEY'
      ) {
        return next(new AppError('Bearer token is invalid or expired.', 401, 'INVALID_TOKEN'));
      }

      return next(error);
    }
  };
}

export function createOptionalAuthenticate(verifyToken = verifyBearerToken) {
  const authenticate = createAuthenticate(verifyToken);

  return function optionalAuthenticate(req, res, next) {
    if (!req.get('authorization')) {
      return next();
    }

    return authenticate(req, res, next);
  };
}

export function requireRole(...allowedRoles) {
  return function authorize(req, res, next) {
    if (!req.auth) {
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    const userRoles = Array.isArray(req.auth.role)
      ? req.auth.role
      : [req.auth.role];

    if (!allowedRoles.some((role) => userRoles.includes(role))) {
      return next(new AppError('You are not authorized to perform this action.', 403, 'FORBIDDEN'));
    }

    return next();
  };
}

export const authenticate = createAuthenticate();
export const optionalAuthenticate = createOptionalAuthenticate();
