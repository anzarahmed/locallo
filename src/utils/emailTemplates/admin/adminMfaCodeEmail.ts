import { escapeHtml } from '../sellerEmailLayout';
import type { EmailContent } from '../sellerEmailLayout';

function renderText(code: string, expiresInMinutes: number): string {
  return [
    'Your Localo Admin verification code is:',
    '',
    code,
    '',
    `This code expires in ${expiresInMinutes} minute${expiresInMinutes === 1 ? '' : 's'}.`,
    'If you did not request this code, ignore this email and consider changing your password.',
    '',
    'Team Loccalo',
  ].join('\n');
}

export function adminMfaCodeEmail(code: string, expiresInMinutes: number): EmailContent {
  const subject = 'Your Localo Admin verification code';
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f4f6;padding:24px 12px">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden">
            <tr>
              <td style="background:#14817C;padding:24px 32px">
                <span style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:0.5px">Loccalo</span>
                <span style="display:block;font-size:12px;color:#ccfbf1;margin-top:2px">Admin</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px">
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151">Use this code to finish signing in to the admin panel.</p>
                <p style="margin:0 0 16px;padding:16px;background:#f0fdfa;border:1px solid #ccfbf1;border-radius:8px;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:#111827">${escapeHtml(code)}</p>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151">This code expires in <strong>${expiresInMinutes} minute${expiresInMinutes === 1 ? '' : 's'}</strong>.</p>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280">If you did not request this code, ignore this email and consider changing your password.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text: renderText(code, expiresInMinutes) };
}
