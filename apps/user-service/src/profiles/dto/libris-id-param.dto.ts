import { z } from 'zod';

import { parseLibrisIdInput } from '../libris-id.js';

/**
 * Path parameter for `GET /profiles/by-libris-id/:librisId`.
 * Accepts `LB-XXXXXXXX` or bare suffix; normalises to stored suffix.
 */
export const librisIdParamSchema = z
  .string()
  .min(1)
  .transform((raw, ctx) => {
    const suffix = parseLibrisIdInput(raw);
    if (suffix === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'Invalid Libris ID',
      });
      return z.NEVER;
    }
    return suffix;
  });

export type LibrisIdParam = z.infer<typeof librisIdParamSchema>;