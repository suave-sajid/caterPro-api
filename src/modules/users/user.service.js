import userRepository from './user.repository.js';

function toPublicUser(user) {
  return {
    id: String(user.id ?? user._id),
    name: typeof user.name === 'string' ? user.name : null,
    email: typeof user.email === 'string' ? user.email : null,
    role: typeof user.role === 'string' ? user.role : null,
    banned: user.banned === true,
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
  };
}

export default createUserService();
