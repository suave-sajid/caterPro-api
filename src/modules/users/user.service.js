import AppError from '../../utils/AppError.js';
import userRepository, {
  customerRoles,
  managerRoles,
} from './user.repository.js';

function normalizeRole(role) {
  return typeof role === 'string'
    ? role.toLowerCase().replace(/[\s_-]+/g, '')
    : '';
}

function isAdmin(role) {
  return normalizeRole(role) === 'admin';
}

function isManager(role) {
  return ['cateringmanager', 'manager'].includes(normalizeRole(role));
}

function toPublicUser(user) {
  return {
    id: String(user.id ?? user._id),
    name: typeof user.name === 'string' ? user.name : null,
    email: typeof user.email === 'string' ? user.email : null,
    image: typeof user.image === 'string' ? user.image : null,
    role: typeof user.role === 'string' ? user.role : null,
    banned: user.banned === true,
    active: user.banned !== true,
    createdAt: user.createdAt ?? null,
  };
}

export function createUserService(repository = userRepository) {
  return {
    async list(query) {
      const result = await repository.list(query);
      return {
        ...result,
        items: result.items.map(toPublicUser),
      };
    },

    async getById(id) {
      const user = await repository.findById(id);
      if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
      return toPublicUser(user);
    },

    async authorizeManager(id) {
      const user = await repository.findById(id);
      if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
      if (isAdmin(user.role)) {
        throw new AppError('Administrator roles cannot be changed through this endpoint.', 403, 'ROLE_CHANGE_FORBIDDEN');
      }
      if (isManager(user.role)) return toPublicUser(user);
      if (!customerRoles.includes(user.role)) {
        throw new AppError('Only customer accounts can be authorized as managers.', 409, 'INVALID_ROLE_TRANSITION');
      }

      const updated = await repository.updateRole(id, 'Catering Manager', customerRoles);
      if (!updated) {
        throw new AppError('The user role changed before authorization completed.', 409, 'USER_ROLE_CHANGED');
      }
      return toPublicUser(updated);
    },

    async updateRole(id, role) {
      if (!['Customer', 'Catering Manager', 'Admin'].includes(role)) {
        throw new AppError(
          'Only customer, catering manager, and admin roles can be assigned.',
          403,
          'ROLE_CHANGE_FORBIDDEN',
        );
      }

      const user = await repository.findById(id);
      if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
      if (isAdmin(user.role)) {
        throw new AppError('Administrator roles cannot be changed through this endpoint.', 403, 'ROLE_CHANGE_FORBIDDEN');
      }
      if (!customerRoles.includes(user.role) && !managerRoles.includes(user.role)) {
        throw new AppError('This account role cannot be changed.', 409, 'INVALID_ROLE_TRANSITION');
      }

      const allowedRoles = [...customerRoles, ...managerRoles];
      const updated = await repository.updateRole(id, role, allowedRoles);
      if (!updated) {
        throw new AppError('The user role changed before this update completed.', 409, 'USER_ROLE_CHANGED');
      }
      return toPublicUser(updated);
    },

    async setManagerActive(id, active) {
      const user = await repository.findById(id);
      if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
      if (!isManager(user.role)) {
        throw new AppError('Only catering manager accounts can be activated or deactivated.', 409, 'NOT_A_MANAGER');
      }

      const updated = await repository.setManagerActive(id, active);
      if (!updated) {
        throw new AppError('The manager role changed before this update completed.', 409, 'USER_ROLE_CHANGED');
      }
      return toPublicUser(updated);
    },
  };
}

export default createUserService();
