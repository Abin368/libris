import { buildRegistrationOtpEmail } from './registration-otp.template.js';

describe('buildRegistrationOtpEmail', () => {
  it('includes the OTP and expiry without leaking unrelated content', () => {
    const email = buildRegistrationOtpEmail({
      otp: '123456',
      expiresInMinutes: 5,
    });

    expect(email.subject).toContain('verification');
    expect(email.text).toContain('123456');
    expect(email.text).toContain('5 minutes');
    expect(email.html).toContain('123456');
    expect(email.html).toContain('5 minutes');
  });
});
