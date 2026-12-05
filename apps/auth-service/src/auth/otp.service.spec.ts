import type { AuthSettings } from './auth-settings.js';
import { OtpService } from './otp.service.js';

describe('OtpService', () => {
  const settings = {
    otpHashPepper: 'unit-test-otp-pepper-32chars-min!!',
  } as AuthSettings;
  const service = new OtpService(settings);

  it('generates a six-digit zero-padded OTP', () => {
    for (let i = 0; i < 50; i += 1) {
      const otp = service.generate();
      expect(otp).toMatch(/^\d{6}$/);
    }
  });

  it('hashes OTPs with HMAC and never returns the plaintext', () => {
    const otp = '123456';
    const hash = service.hash(otp);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(otp);
  });

  it('verifies matching OTPs and rejects mismatches', () => {
    const otp = '654321';
    const hash = service.hash(otp);
    expect(service.verify(otp, hash)).toBe(true);
    expect(service.verify('000000', hash)).toBe(false);
    expect(service.verify('65432', hash)).toBe(false);
    expect(service.verify('6543210', hash)).toBe(false);
  });
});
