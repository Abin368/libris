import { buildPasswordResetOtpEmail } from './password-reset-otp.template.js';

describe('buildPasswordResetOtpEmail', () => {
  it('includes Libris branding, OTP, expiry, and a security warning', () => {
    const email = buildPasswordResetOtpEmail({
      otp: '123456',
      expiresInMinutes: 5,
    });

    expect(email.subject).toContain('Libris');
    expect(email.text).toContain('123456');
    expect(email.text).toContain('5 minutes');
    expect(email.text.toLowerCase()).toContain('did not request');
    expect(email.html).toContain('Libris');
    expect(email.html).toContain('123456');
    expect(email.html).toContain('5 minutes');
  });
});
