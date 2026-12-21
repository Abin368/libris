import { z } from 'zod';

import type { ActorDto } from '../../social/dto/social-response.dto.js';

export const COMMENT_MAX_LENGTH = 1000;

/** Control characters other than tab, newline and carriage return. */
function hasDisallowedControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if ((code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export const activityIdParamSchema = z.uuid();
export type ActivityIdParam = z.infer<typeof activityIdParamSchema>;

export const commentIdParamSchema = z.uuid();
export type CommentIdParam = z.infer<typeof commentIdParamSchema>;

export const commentBodySchema = z.strictObject({
  body: z
    .string()
    .trim()
    .min(1)
    .max(COMMENT_MAX_LENGTH)
    .refine((value) => !hasDisallowedControlChar(value), {
      message: 'Comment contains unsupported characters',
    }),
});

export type CommentBodyDto = z.infer<typeof commentBodySchema>;

export interface ActivityEngagementDto {
  likeCount: number;
  commentCount: number;
  likedByViewer: boolean;
  /**
   * Viewer may like and comment. Summaries are only returned to the actor and
   * accepted friends, so this is currently always `true` when present.
   */
  canInteract: boolean;
}

export interface LikeStateDto {
  activityId: string;
  liked: boolean;
  likeCount: number;
}

export interface CommentDto {
  id: string;
  activityId: string;
  author: ActorDto;
  body: string;
  createdAt: string;
  editedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface PaginatedCommentsDto {
  items: CommentDto[];
  total: number;
  nextCursor: string | null;
}
