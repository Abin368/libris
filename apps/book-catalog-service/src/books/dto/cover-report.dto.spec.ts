import { createCoverReportSchema } from './cover-report.dto.js';

const BOOK_ID = '0192f5a0-0000-7000-8000-000000000001';

describe('createCoverReportSchema', () => {
  it('accepts bookId with an issue type', () => {
    const result = createCoverReportSchema.safeParse({
      bookId: BOOK_ID,
      issueType: 'MISSING',
    });
    expect(result.success).toBe(true);
  });

  it('accepts providerVolumeId with an issue type', () => {
    const result = createCoverReportSchema.safeParse({
      providerVolumeId: 'vol-1',
      issueType: 'OTHER',
      description: 'Blurry',
    });
    expect(result.success).toBe(true);
  });

  it('rejects when both bookId and providerVolumeId are set', () => {
    const result = createCoverReportSchema.safeParse({
      bookId: BOOK_ID,
      providerVolumeId: 'vol-1',
      issueType: 'MISSING',
    });
    expect(result.success).toBe(false);
  });

  it('rejects when neither bookId nor providerVolumeId is set', () => {
    const result = createCoverReportSchema.safeParse({
      issueType: 'MISSING',
    });
    expect(result.success).toBe(false);
  });
});
