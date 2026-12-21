import express from 'express';
import validateRequest from '../../middleware/validateRequest.js';
import assistantController from './assistant.controller.js';
import { assistantChatSchema } from './assistant.validation.js';

export function createAssistantRouter({ controller = assistantController } = {}) {
  const router = express.Router();

  router.post(
    '/chat',
    validateRequest(assistantChatSchema),
    controller.chat,
  );

  return router;
}

export default createAssistantRouter();
