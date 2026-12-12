import {
  AVATAR_URL_MAX_LENGTH,
  BIO_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  updateProfileSchema,
} from './update-profile.dto.js';

describe('updateProfileSchema', () => {
  it('accepts every field', () => {
    const body = {
      displayName: 'Reader One',
      bio: 'I like books.',
      avatarUrl: 'https://cdn.example.com/avatars/1.png',
      preferredGenres: ['fantasy', 'mystery'],
    };

    const result = updateProfileSchema.safeParse(body);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(body);
  });

  it.each([
    ['displayName', { displayName: 'Reader' }],
    ['bio', { bio: 'Hello' }],
    ['avatarUrl', { avatarUrl: 'http://example.com/a.png' }],
    ['preferredGenres', { preferredGenres: ['science-fiction'] }],
  ])(
    'accepts a body with only %s and keeps omitted fields absent',
    (_f, body) => {
      const result = updateProfileSchema.safeParse(body);

      expect(result.success).toBe(true);
      expect(result.data).toStrictEqual(body);
    },
  );

  it('trims the display name', () => {
    const result = updateProfileSchema.safeParse({
      displayName: '  Reader \t',
    });

    expect(result.data).toEqual({ displayName: 'Reader' });
  });

  it('accepts explicit null for bio and avatarUrl so they can be cleared', () => {
    const result = updateProfileSchema.safeParse({
      bio: null,
      avatarUrl: null,
    });

    expect(result.success).toBe(true);
    expect(result.data).toStrictEqual({ bio: null, avatarUrl: null });
  });

  it('accepts an empty bio string', () => {
    expect(updateProfileSchema.safeParse({ bio: '' }).success).toBe(true);
  });

  describe('empty and unknown input', () => {
    it('rejects an empty object', () => {
      expect(updateProfileSchema.safeParse({}).success).toBe(false);
    });

    it.each([null, 'text', 42, [], undefined])(
      'rejects a non-object body: %j',
      (body) => {
        expect(updateProfileSchema.safeParse(body).success).toBe(false);
      },
    );

    it.each([
      'id',
      'librisId',
      'createdAt',
      'updatedAt',
      'profileVersion',
      'userId',
      'sub',
      'email',
      'role',
      'password',
    ])('rejects the unknown property %s instead of stripping it', (key) => {
      const result = updateProfileSchema.safeParse({
        displayName: 'Reader',
        [key]: 'x',
      });

      expect(result.success).toBe(false);
    });

    it('rejects an unknown property on its own', () => {
      expect(updateProfileSchema.safeParse({ id: 'x' }).success).toBe(false);
    });
  });

  describe('displayName', () => {
    it.each([
      ['an empty string', ''],
      ['whitespace only', '   \t\n'],
      ['null', null],
      ['a number', 5],
      ['an object', { a: 1 }],
      ['an array', ['a']],
    ])('rejects %s', (_name, displayName) => {
      expect(updateProfileSchema.safeParse({ displayName }).success).toBe(
        false,
      );
    });

    it(`accepts ${DISPLAY_NAME_MAX_LENGTH} characters and rejects more`, () => {
      expect(
        updateProfileSchema.safeParse({
          displayName: 'a'.repeat(DISPLAY_NAME_MAX_LENGTH),
        }).success,
      ).toBe(true);
      expect(
        updateProfileSchema.safeParse({
          displayName: 'a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1),
        }).success,
      ).toBe(false);
    });

    it('measures the length after trimming', () => {
      const displayName = ` ${'a'.repeat(DISPLAY_NAME_MAX_LENGTH)} `;

      expect(updateProfileSchema.safeParse({ displayName }).success).toBe(true);
    });
  });

  describe('bio', () => {
    it(`accepts ${BIO_MAX_LENGTH} characters and rejects more`, () => {
      expect(
        updateProfileSchema.safeParse({ bio: 'a'.repeat(BIO_MAX_LENGTH) })
          .success,
      ).toBe(true);
      expect(
        updateProfileSchema.safeParse({ bio: 'a'.repeat(BIO_MAX_LENGTH + 1) })
          .success,
      ).toBe(false);
    });

    it.each([5, true, { a: 1 }, ['a']])('rejects the non-string %j', (bio) => {
      expect(updateProfileSchema.safeParse({ bio }).success).toBe(false);
    });
  });

  describe('avatarUrl', () => {
    it.each([
      'http://example.com/a.png',
      'https://example.com',
      'https://cdn.example.com:8443/a/b.png?size=64#x',
      'HTTPS://EXAMPLE.COM/A.PNG',
    ])('accepts the HTTP(S) URL %s', (avatarUrl) => {
      expect(updateProfileSchema.safeParse({ avatarUrl }).success).toBe(true);
    });

    it.each([
      ['an empty string', ''],
      ['plain text', 'not a url'],
      ['a relative path', '/avatars/1.png'],
      ['a protocol-relative URL', '//example.com/a.png'],
      ['javascript:', 'javascript:alert(1)'],
      ['data:', 'data:image/png;base64,AAAA'],
      ['file:', 'file:///etc/passwd'],
      ['ftp:', 'ftp://example.com/a.png'],
      ['a scheme without a host', 'https://'],
      ['a URL with leading whitespace', ' https://example.com/a.png'],
      ['a URL with an embedded space', 'https://exa mple.com/a.png'],
      ['a number', 5],
    ])('rejects %s', (_name, avatarUrl) => {
      expect(updateProfileSchema.safeParse({ avatarUrl }).success).toBe(false);
    });

    it(`rejects a URL longer than ${AVATAR_URL_MAX_LENGTH} characters`, () => {
      const prefix = 'https://example.com/';
      const exact = prefix + 'a'.repeat(AVATAR_URL_MAX_LENGTH - prefix.length);

      expect(exact).toHaveLength(AVATAR_URL_MAX_LENGTH);
      expect(updateProfileSchema.safeParse({ avatarUrl: exact }).success).toBe(
        true,
      );
      expect(
        updateProfileSchema.safeParse({ avatarUrl: `${exact}a` }).success,
      ).toBe(false);
    });
  });

  describe('preferredGenres', () => {
    it('accepts supported canonical ids', () => {
      const result = updateProfileSchema.safeParse({
        preferredGenres: ['fantasy', 'science-fiction', 'mystery'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        preferredGenres: ['fantasy', 'science-fiction', 'mystery'],
      });
    });

    it('rejects unknown genre ids', () => {
      const result = updateProfileSchema.safeParse({
        preferredGenres: ['fantasy', 'cyberpunk'],
      });

      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(
        'preferredGenres contains unsupported genre ids',
      );
    });

    it('normalizes casing, trims whitespace and removes duplicates', () => {
      const result = updateProfileSchema.safeParse({
        preferredGenres: [' Fantasy ', 'FANTASY', 'Science-Fiction', 'mystery'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        preferredGenres: ['fantasy', 'science-fiction', 'mystery'],
      });
    });

    it('accepts an empty array to clear the list', () => {
      const result = updateProfileSchema.safeParse({ preferredGenres: [] });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ preferredGenres: [] });
    });

    it('rejects a non-array value', () => {
      expect(
        updateProfileSchema.safeParse({ preferredGenres: 'fantasy' }).success,
      ).toBe(false);
    });
  });

  it('does not echo submitted values in validation errors', () => {
    const secret = 'super-secret-bio-'.repeat(40);
    const result = updateProfileSchema.safeParse({
      bio: secret,
      avatarUrl: 'javascript:secret-payload',
    });

    expect(result.success).toBe(false);
    const issues = JSON.stringify(result.error?.issues);
    expect(issues).not.toContain('super-secret-bio');
    expect(issues).not.toContain('secret-payload');
  });
});
