import { createRemoteJWKSet, jwtVerify } from 'jose';
import config from '../config/env.js';
import userRepository from '../modules/users/user.repository.js';
import AppError from '../utils/AppError.js';

const betterAuthJwtAlgorithms = ['EdDSA', 'ES256', 'ES512', 'PS256', 'RS256'];

export function createAuthenticate({
  authUrl = config.betterAuthUrl,
  fetchSession = fetch,
} = {}) {
  return async function authenticate(req, _res, next) {
    const cookie = req.get('cookie');
    if (!cookie) {
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    try {
      const response = await fetchSession(
        `${authUrl}/api/auth/get-session`,
        {
          headers: { cookie, accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        },
      );

      if (response.status === 401) {
        return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
      }
      if (!response.ok) {
        throw new Error(`Better Auth returned HTTP ${response.status}.`);
      }

      const session = await response.json();
      const user = session?.user;
      if (typeof user?.id !== 'string' || !user.id) {
        return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
      }

      req.authUser = { id: user.id, role: user.role };
      return next();
    } catch (error) {
      if (error instanceof AppError) {
        return next(error);
      }
      return next(
        new AppError(
          'Authentication service is unavailable.',
          503,
          'AUTHENTICATION_UNAVAILABLE',
        ),
      );
    }
  };
}

export function createJwtAuthenticate({
  authUrl = config.betterAuthUrl,
  resolveUser = userRepository.findAuthUserById,
  jwks = createRemoteJWKSet(new URL('/api/auth/jwks', authUrl), {
    timeoutDuration: 5000,
  }),
} = {}) {
  return async function authenticateJwt(req, _res, next) {
    const authorization = req.get('authorization') || '';
    const match = authorization.match(/^Bearer\s+(\S+)$/i);
    if (!match) {
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    let payload;
    try {
      ({ payload } = await jwtVerify(match[1], jwks, {
        issuer: authUrl,
        audience: authUrl,
        algorithms: betterAuthJwtAlgorithms,
      }));
    } catch (error) {
      if (error instanceof TypeError || error?.code === 'ERR_JWKS_TIMEOUT') {
        return next(new AppError(
          'Authentication service is unavailable.',
          503,
          'AUTHENTICATION_UNAVAILABLE',
        ));
      }
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    let user;
    try {
      user = await resolveUser(payload.sub);
    } catch {
      return next(new AppError(
        'Authentication service is unavailable.',
        503,
        'AUTHENTICATION_UNAVAILABLE',
      ));
    }
    if (!user || user.banned === true) {
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    req.authUser = {
      id: payload.sub,
      role: typeof user.role === 'string' ? user.role : undefined,
    };
    return next();
  };
}

export function requireRole(requiredRole) {
  return function authorizeRole(req, _res, next) {
    if (!req.authUser) {
      return next(new AppError('Authentication is required.', 401, 'UNAUTHENTICATED'));
    }

    const role = String(req.authUser.role || '').trim().toLowerCase();
    const isManagerRole =
      requiredRole === 'catering-manager'
      && [
        'catering manager',
        'catering-manager',
        'catering_manager',
        'cateringmanager',
        'manager',
      ].includes(role);

    if (role !== requiredRole && !isManagerRole) {
      return next(new AppError('You do not have permission to perform this action.', 403, 'FORBIDDEN'));
    }

    return next();
  };
}

export default createAuthenticate();
