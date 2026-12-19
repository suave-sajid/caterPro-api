import express from 'express';
import { createJwtAuthenticate, requireRole } from '../../middleware/authenticate.js';
import validateRequest from '../../middleware/validateRequest.js';
import customerController from './customer.controller.js';
import {
  updateCustomerImageSchema,
  updateCustomerProfileSchema,
} from './customer.validation.js';

export function createCustomerRouter({
  controller = customerController,
  authenticate = createJwtAuthenticate(),
  authorize = requireRole,
} = {}) {
  const router = express.Router();

  router.use(authenticate, authorize('customer'));
  router.get('/dashboard', controller.getDashboard);
  router.get('/profile', controller.getProfile);
  router.patch(
    '/profile',
    validateRequest(updateCustomerProfileSchema),
    controller.updateProfile,
  );
  router.patch(
    '/profile/image',
    validateRequest(updateCustomerImageSchema),
    controller.updateProfileImage,
  );

  return router;
}

export default createCustomerRouter();
