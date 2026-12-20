import AppError from '../../utils/AppError.js';
import managerRepository from './manager.repository.js';

export function createManagerService(repository = managerRepository) {
  return {
    getOverview(managerId) {
      if (typeof managerId !== 'string' || managerId.length === 0) {
        throw new AppError('Authentication is required.', 401, 'UNAUTHENTICATED');
      }
      return repository.overview(managerId);
    },
  };
}

export default createManagerService();
