import { z } from 'zod';

export const userIdParamSchema = z.uuid();

export type UserIdParam = z.infer<typeof userIdParamSchema>;