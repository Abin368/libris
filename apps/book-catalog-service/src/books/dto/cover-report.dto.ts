import { z } from 'zod';

import { bookIdParamSchema, googleBooksVolumeIdParamSchema } from './book-params.dto.js';

export const COVER_ISSUE_TYPES = [
  'MISSING',
  'INCORRECT',
  'WRONG_EDITION',
  'OTHER',
] as const;

export const COVER_ISSUE_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;

export const COVER_REPORT_DESCRIPTION_MAX = 2000;
export const COVER_REPORT_NOTE_MAX = 2000;
export const COVER_REPORT_LIST_LIMIT_DEFAULT = 20;
export const COVER_REPORT_LIST_LIMIT_CAP = 50;

export const createCoverReportSchema = z
  .strictObject({
    bookId: bookIdParamSchema.optional(),
    providerVolumeId: googleBooksVolumeIdParamSchema.optional(),
    issueType: z.enum(COVER_ISSUE_TYPES),
    description: z
      .string()
      .trim()
      .min(1)
      .max(COVER_REPORT_DESCRIPTION_MAX)
      .optional(),
    suggestedImageUrl: z.string().trim().min(1).max(2048).optional(),
  })
  .superRefine((value, ctx) => {
    const hasBookId = value.bookId !== undefined;
    const hasProvider = value.providerVolumeId !== undefined;
    if (hasBookId === hasProvider) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide exactly one of bookId or providerVolumeId',
        path: hasBookId ? ['bookId'] : ['providerVolumeId'],
      });
    }
  });

export type CreateCoverReportDto = z.infer<typeof createCoverReportSchema>;

export const listAdminCoverReportsQuerySchema = z.strictObject({
  status: z.enum(COVER_ISSUE_STATUSES).optional(),
  issueType: z.enum(COVER_ISSUE_TYPES).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(COVER_REPORT_LIST_LIMIT_CAP)
    .default(COVER_REPORT_LIST_LIMIT_DEFAULT),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListAdminCoverReportsQuery = z.infer<
  typeof listAdminCoverReportsQuerySchema
>;

export const reviewCoverReportSchema = z.strictObject({
  decision: z.enum(['APPROVE', 'REJECT']),
  coverOverrideUrl: z
    .union([z.string().trim().min(1).max(2048), z.null()])
    .optional(),
  reviewNote: z.string().trim().min(1).max(COVER_REPORT_NOTE_MAX).optional(),
});

export type ReviewCoverReportDto = z.infer<typeof reviewCoverReportSchema>;

export const setCoverOverrideSchema = z.strictObject({
  coverOverrideUrl: z.union([z.string().trim().min(1).max(2048), z.null()]),
});

export type SetCoverOverrideDto = z.infer<typeof setCoverOverrideSchema>;

export const coverReportIdParamSchema = z.uuid();
