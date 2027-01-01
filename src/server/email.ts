/**
 * Transactional email (verification, password reset).
 * Uses Cloudflare Email Service when the EMAIL binding exists, otherwise Resend when
 * RESEND_API_KEY is set. Outside production, if neither is configured, the email is
 * logged to the Worker console so the flow can be tested.
 */
import { esc } from '@/lib/html';

export interface Mail { to: string; subject: string; heading: string; body: string; action?: { label: string; url: string }; /** A one-time code shown large instead of a button (sign-in). */ code?: string; footnote: string }

/** The OC mark, served from the site's open /icons/ folder (mail clients can't draw inline SVG). */
const MARK = 'https://opuscollect.net/icons/icon-192.png';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

/**
 * One look for every Opus email: black and white, the mark, the system font, few words.
 * Designed dark (the brand default) with the colours stated outright, so mail apps in either mode keep it.
 */
function render(m: Mail) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(m.subject)}</title></head>
<body style="margin:0;padding:0;background:#0a0a0a;font-family:${FONT};color:#f4f4f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0a0a0a" style="background:#0a0a0a"><tr><td align="center" style="padding:40px 20px 48px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px"><tr><td style="font-family:${FONT}">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 40px"><tr>
<td style="padding-right:12px"><img src="${MARK}" width="36" height="36" alt="" style="display:block;border:0;border-radius:8px"></td>
<td style="font-family:${FONT};font-size:13px;font-weight:600;letter-spacing:.16em;color:#f4f4f4">OPUS COLLECTIVE</td>
</tr></table>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;font-weight:700;letter-spacing:-.02em;color:#f4f4f4">${esc(m.heading)}</h1>
<p style="margin:0 0 28px;font-size:16px;line-height:1.5;color:#a3a3a3">${esc(m.body)}</p>
${m.code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px"><tr><td align="center" bgcolor="#171717" style="background:#171717;border-radius:14px;padding:22px 12px;font-family:${FONT};font-size:36px;line-height:1;font-weight:700;letter-spacing:.3em;color:#ffffff">${esc(m.code)}</td></tr></table>` : ''}${m.action ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td bgcolor="#f4f4f4" style="background:#f4f4f4;border-radius:999px"><a href="${esc(m.action.url)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:16px;font-weight:600;color:#0a0a0a;text-decoration:none">${esc(m.action.label)}</a></td></tr></table>
<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#737373">Or open this link:<br><a href="${esc(m.action.url)}" style="color:#a3a3a3;word-break:break-all">${esc(m.action.url)}</a></p>` : ''}
<p style="margin:28px 0 0;padding-top:20px;border-top:1px solid #262626;font-size:13px;line-height:1.5;color:#737373">${esc(m.footnote)}</p>
<p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:#525252">The Future. The Legacy. The Sound.</p>
</td></tr></table>
</td></tr></table></body></html>`;
  const text = `${m.heading}\n\n${m.body}\n\n${m.code ? m.code + '\n\n' : ''}${m.action ? `${m.action.label}: ${m.action.url}\n\n` : ''}${m.footnote}\n\nOpus Collective`;
  return { html, text };
}

export type EmailResult = 'sent' | 'logged' | 'unconfigured';

export async function sendMail(env: Env, m: Mail): Promise<EmailResult> {
  const { html, text } = render(m);
  const from = env.EMAIL_FROM || 'Opus Collective <hello@opuscollect.net>';
  if (env.EMAIL) {
    await env.EMAIL.send({ from, to: m.to, subject: m.subject, html, text });
    return 'sent';
  }
  if (env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      signal: AbortSignal.timeout(10_000),
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, html, text }),
    });
    if (!r.ok) throw new Error(`Resend error ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return 'sent';
  }
  if (env.SITE_ENV !== 'production') {
    console.log(`[email:dev] to=${m.to} subject="${m.subject}" ${m.code ? `code=${m.code}` : `link=${m.action?.url}`}`);
    return 'logged';
  }
  console.error('[email] No email provider configured; message not sent:', m.subject);
  return 'unconfigured';
}

export const verifyEmailMail = (to: string, url: string): Mail => ({
  to, subject: 'Confirm your email for Opus',
  heading: 'Confirm your email',
  body: 'Confirm your email to finish setting up Opus. The link works for 24 hours.',
  action: { label: 'Confirm email', url },
  footnote: "Didn't create an Opus account? Ignore this email.",
});

export const resetPasswordMail = (to: string, url: string): Mail => ({
  to, subject: 'Reset your Opus password',
  heading: 'Reset your password',
  body: 'Choose a new password for Opus. The link works once, for 1 hour.',
  action: { label: 'Choose a new password', url },
  footnote: "Didn't ask for this? Ignore this email and your password stays the same.",
});

/** A plain notification with one button (bookings, requests). */
export const noticeMail = (to: string, subject: string, heading: string, body: string, label: string, url: string, footnote = 'You’re receiving this because of activity on Opus.'): Mail => ({
  to, subject, heading, body, action: { label, url }, footnote,
});

/** The code a new member types right after signing up. Subject and body lead with the code so phones can offer it from Mail. */
export const confirmCodeMail = (to: string, code: string): Mail => ({
  to, subject: `${code} is your Opus code`,
  heading: 'Confirm your email',
  body: 'Welcome to Opus. Enter this code to confirm your email. It works once, for 10 minutes.',
  code,
  footnote: "Didn't create an Opus account? Ignore this email.",
});

export const loginCodeMail = (to: string, code: string): Mail => ({
  to, subject: `${code} is your Opus sign-in code`,
  heading: 'Your sign-in code',
  body: 'Enter this code to sign in. It works once, for 10 minutes.',
  code,
  footnote: "Didn't try to sign in? Ignore this email. Nobody gets in without the code.",
});
