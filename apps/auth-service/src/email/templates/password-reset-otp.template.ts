export interface PasswordResetOtpTemplateInput {
  readonly otp: string;
  readonly expiresInMinutes: number;
}

export function buildPasswordResetOtpEmail({
  otp,
  expiresInMinutes,
}: PasswordResetOtpTemplateInput): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = 'Your Libris password reset code';
  const text = [
    'Libris password reset',
    '',
    `Your one-time code is: ${otp}`,
    `This code expires in ${expiresInMinutes} minutes.`,
    '',
    'If you did not request a password reset, you can ignore this email. Your account remains secure.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#0b0b0b;color:#ffffff;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0b0b0b;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:480px;background:#151515;border:1px solid #303030;border-radius:12px;padding:32px;">
          <tr>
            <td style="font-size:28px;font-weight:700;color:#ffd400;letter-spacing:-0.02em;">Libris</td>
          </tr>
          <tr>
            <td style="padding-top:20px;font-size:18px;font-weight:600;color:#ffffff;">Password reset code</td>
          </tr>
          <tr>
            <td style="padding-top:12px;font-size:15px;line-height:1.5;color:#b8b8b8;">
              Use this one-time code to reset your Libris password. It expires in ${expiresInMinutes} minutes.
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:28px 0;">
              <div style="display:inline-block;padding:14px 28px;background:#1d1d1d;border:1px solid #303030;border-radius:8px;font-size:28px;letter-spacing:0.35em;font-weight:700;color:#ffd400;">
                ${otp}
              </div>
            </td>
          </tr>
          <tr>
            <td style="font-size:13px;line-height:1.5;color:#858585;">
              If you did not request a password reset, you can ignore this email. Your account remains secure.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}
