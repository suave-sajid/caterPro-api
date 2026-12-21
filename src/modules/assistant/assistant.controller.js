import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/apiResponse.js';
import assistantService from './assistant.service.js';

export function createAssistantController(service = assistantService) {
  return {
    chat: asyncHandler(async (req, res) => {
      const result = await service.chat(req.body);
      res.status(200).json(success('Assistant response generated.', result));
    }),
  };
}

export default createAssistantController();
