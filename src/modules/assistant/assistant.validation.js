import { z } from 'zod';

const messageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(3000),
}).strict();

const eventDetailsSchema = z.object({
  eventType: z.string().trim().max(80).optional(),
  guestCount: z.number().int().min(1).max(100000).optional(),
  budget: z.number().finite().min(0).max(1000000000).optional(),
  foodPreferences: z.string().trim().max(500).optional(),
}).strict();

export const assistantChatSchema = z.object({
  messages: z.array(messageSchema)
    .min(1)
    .max(12)
    .refine((messages) => messages[messages.length - 1]?.role === 'user', {
      message: 'The latest chat message must be from the customer.',
    })
    .refine(
      (messages) => messages.reduce((total, message) => total + message.content.length, 0) <= 8000,
      { message: 'The conversation is too long. Start a new chat.' },
    ),
  eventDetails: eventDetailsSchema.default({}),
}).strict();
