import config from '../config/env.js';
import AppError from '../utils/AppError.js';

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
        'caterer',
        'manager',
      ].includes(role);

    if (role !== requiredRole && !isManagerRole) {
      return next(new AppError('You do not have permission to perform this action.', 403, 'FORBIDDEN'));
    }

    return next();
  };
}

export default createAuthenticate();
