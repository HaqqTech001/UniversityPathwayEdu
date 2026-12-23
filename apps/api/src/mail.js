function required(key) {
  const value = process.env[key]?.trim();
  if (!value) throw new Error('Missing email configuration: ' + key);
  return value;
}

// Resend uses HTTPS, avoiding SMTP port restrictions on Render free services.
export function isMailerConfigured() {
  return (process.env.MAIL_PROVIDER || 'resend') === 'resend'
    && Boolean(process.env.RESEND_API_KEY?.trim())
    && Boolean(process.env.MAIL_FROM_NOREPLY?.trim() || process.env.MAIL_FROM?.trim());
}

export function getMailer() {
  const provider = process.env.MAIL_PROVIDER || 'resend';
  if (provider !== 'resend') throw new Error('Unsupported mail provider: ' + provider + '. Configure MAIL_PROVIDER=resend.');
  required('RESEND_API_KEY');
  if (!process.env.MAIL_FROM_NOREPLY?.trim() && !process.env.MAIL_FROM?.trim()) {
    throw new Error('Missing email configuration: MAIL_FROM_NOREPLY (or legacy MAIL_FROM)');
  }
  return { provider };
}

const senderConfig = { noreply: 'MAIL_FROM_NOREPLY', support: 'MAIL_FROM_SUPPORT', admissions: 'MAIL_FROM_ADMISSIONS' };
const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const textToHtml = value => String(value || '').split(/\n{2,}/).filter(part => part.trim()).map(part =>
  '<p style="margin:0 0 16px;color:#27344b;font-size:15px;line-height:1.8">' + part.split('\n').map(escapeHtml).join('<br>') + '</p>'
).join('');

function buildBrandedEmail({ subject, text, html, origin, audience, securityCode, studentId, actionUrl, actionLabel }) {
  const audienceLabel = audience === 'guardian' ? 'PARENT &amp; GUARDIAN COMMUNICATION'
    : audience === 'staff' ? 'STAFF &amp; ADMINISTRATION' : 'STUDENT &amp; ACADEMIC SERVICES';
  const content = html
    ? '<div style="color:#27344b;font-size:15px;line-height:1.8">' + html + '</div>'
    : textToHtml(text);
  const codeCard = securityCode ? '<div style="margin:22px 0;padding:20px 16px;background:#F3F5FA;border:1px solid #E2E7F0;border-radius:12px;text-align:center"><div style="font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#64718A">Your secure verification code</div><div style="margin-top:9px;color:#111A43;font-size:32px;font-weight:800;letter-spacing:8px;font-family:Arial,sans-serif">' + escapeHtml(securityCode) + '</div><div style="margin-top:8px;color:#64718A;font-size:11px">This code expires in 10 minutes.</div></div>' : '';
  const studentCard = studentId ? '<div style="margin:18px 0;padding:16px 18px;background:#F7F8FC;border:1px solid #E4E9F2;border-left:4px solid #D5A75B;border-radius:10px"><div style="font-size:10px;font-weight:700;letter-spacing:1.3px;color:#64718A;text-transform:uppercase">Your official Student ID</div><div style="margin-top:7px;color:#111A43;font-size:22px;font-weight:800;letter-spacing:1px">' + escapeHtml(studentId) + '</div><div style="margin-top:7px;color:#536078;font-size:12px;line-height:1.6">Keep this ID safe. You can use it or your registered email address to sign in.</div></div>' : '';
  const action = actionUrl && actionLabel && /^https:\/\//i.test(actionUrl)
    ? '<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0"><tr><td bgcolor="#C62839" style="border-radius:9px"><a href="' + escapeHtml(actionUrl) + '" style="display:inline-block;padding:14px 22px;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700">' + escapeHtml(actionLabel) + '</a></td></tr></table>' : '';
  const security = /verification|password|recovery|security|otp|code/i.test(subject)
    ? '<div style="margin-top:20px;padding:13px 15px;background:#FFF9ED;border-left:3px solid #D5A75B;color:#72521F;font-size:12px;line-height:1.7"><strong>Security reminder:</strong> Never share your password or verification code with anyone.</div>' : '';
  const preview = escapeHtml(String(text || subject).replace(/\s+/g, ' ').slice(0, 145));
  // Email images must use the canonical public website origin, not PUBLIC_WEB_URL (which may point at the API host or a preview deployment).
  const logoUrl = (process.env.EMAIL_LOGO_URL?.trim() || 'https://www.pathwayeduconsult.com/images/pathway-logos/pathway-header.png');
  // Embed the logo as an inline CID attachment so recipients do not depend on remote-image loading.
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(subject) + '</title></head>' +
    '<body style="margin:0;padding:26px 12px;background:#F1F3F8;font-family:Arial,Helvetica,sans-serif;color:#27344b">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + preview + '</div>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E8F0;border-radius:16px;overflow:hidden">' +
    '<tr><td style="height:6px;background:#C62839"></td></tr>' +
    '<tr><td align="center" style="padding:24px 22px 20px"><img src="cid:upec-brand-logo" width="245" alt="University Pathway Educational Consult" style="display:block;width:245px;max-width:90%;height:auto;border:0"><div style="margin-top:14px;color:#C62839;font-size:10px;font-weight:700;letter-spacing:1.5px">' + audienceLabel + '</div></td></tr>' +
    '<tr><td style="padding:26px 30px 30px;border-top:1px solid #E9EDF3"><div style="color:#B58A42;font-size:10px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;margin-bottom:10px">Official communication</div><h1 style="margin:0 0 20px;color:#111A43;font-size:24px;line-height:1.3">' + escapeHtml(subject) + '</h1>' + content + studentCard + codeCard + action + security + '</td></tr>' +
    '<tr><td style="padding:22px 28px;background:#111A43;border-top:4px solid #D5A75B;color:#D7DCE8;font-size:11px;line-height:1.8"><strong style="color:#FFFFFF;font-size:13px">University Pathway Educational Consult</strong><br>23 Olaiya Street, Sawmill Garage, Ilorin, Kwara State, Nigeria.<br><a href="' + escapeHtml(origin) + '" style="color:#F0C77E;text-decoration:none">www.pathwayeduconsult.com</a><div style="margin-top:12px;padding-top:10px;border-top:1px solid #526080;color:#AEB8D0;font-size:10px">This is an official school communication. Contact the appropriate office through our website if you need assistance.</div></td></tr>' +
    '</table><p style="margin:16px auto 0;text-align:center;color:#98A0B1;font-size:10px">© ' + new Date().getFullYear() + ' University Pathway Educational Consult. All rights reserved.</p></body></html>';
}

export async function sendEmail({ to, subject, text, html, sender: senderType = 'noreply', replyTo, audience = 'student', securityCode, studentId, actionUrl, actionLabel }) {
  if (!to || !subject || (!text && !html)) throw new Error('Missing email fields');
  const senderKey = senderConfig[senderType];
  if (!senderKey) throw new Error('Unsupported email sender: ' + senderType);
  const legacyDefault = senderType === 'noreply' ? process.env.MAIL_FROM?.trim() : '';
  const sender = process.env[senderKey]?.trim() || legacyDefault || required(senderKey);
  const replyKey = senderType === 'support' ? 'MAIL_REPLY_TO_SUPPORT' : senderType === 'admissions' ? 'MAIL_REPLY_TO_ADMISSIONS' : 'MAIL_REPLY_TO_NOREPLY';
  const configuredReplyTo = replyTo?.trim() || process.env[replyKey]?.trim() || process.env.MAIL_REPLY_TO?.trim() || '';
  const origin = (process.env.PUBLIC_WEB_URL || process.env.WEB_URL || 'https://www.pathwayeduconsult.com').replace(/\/$/, '');
  if (!/^https:\/\//i.test(origin)) throw new Error('PUBLIC_WEB_URL must be an HTTPS URL for branded email assets.');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + required('RESEND_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: (process.env.MAIL_FROM_NAME || 'University Pathway Educational Consult') + ' <' + sender + '>',
      to: Array.isArray(to) ? to : [to],
      subject,
      ...(text ? { text } : {}),
      html: buildBrandedEmail({ subject, text, html, origin, audience, securityCode, studentId, actionUrl, actionLabel }),
      attachments: [{ path: logoUrl, filename: 'university-pathway-logo.png', content_type: 'image/png', content_id: 'upec-brand-logo' }],
      ...(configuredReplyTo ? { reply_to: configuredReplyTo } : {}),
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error('Email delivery failed (Resend HTTP ' + response.status + '): ' + (typeof result.message === 'string' ? result.message : 'Resend rejected the email request'));
  return { messageId: result.id, accepted: Array.isArray(to) ? to : [to], rejected: [] };
}

// Server-only. Never expose an arbitrary public email-sending endpoint.
// Supabase Auth confirmation/recovery emails still use Supabase's configured SMTP.
