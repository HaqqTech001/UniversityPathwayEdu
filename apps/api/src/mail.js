function required(key) {
  const value = process.env[key]?.trim();
  if (!value) throw new Error('Missing email configuration: ' + key);
  return value;
}

// Resend uses HTTPS, avoiding SMTP port restrictions on Render free services.
export function getMailer() {
  const provider = process.env.MAIL_PROVIDER || 'resend';
  if (provider !== 'resend') {
    throw new Error('Unsupported mail provider: ' + provider + '. Configure MAIL_PROVIDER=resend.');
  }
  required('RESEND_API_KEY');
  if (!process.env.MAIL_FROM_NOREPLY?.trim() && !process.env.MAIL_FROM?.trim()) {
    throw new Error('Missing email configuration: MAIL_FROM_NOREPLY (or legacy MAIL_FROM)');
  }
  return { provider };
}

const senderConfig = {
  noreply: 'MAIL_FROM_NOREPLY',
  support: 'MAIL_FROM_SUPPORT',
  admissions: 'MAIL_FROM_ADMISSIONS',
};

export async function sendEmail({ to, subject, text, html, sender: senderType = 'noreply', replyTo }) {
  if (!to || !subject || (!text && !html)) throw new Error('Missing email fields');
  const senderKey = senderConfig[senderType];
  if (!senderKey) throw new Error('Unsupported email sender: ' + senderType);
  // MAIL_FROM remains a backward-compatible fallback for the default automated sender.
  const legacyDefault = senderType === 'noreply' ? process.env.MAIL_FROM?.trim() : senderType === 'support' ? (process.env.MAIL_FROM?.trim() || process.env.MAIL_FROM_NOREPLY?.trim()) : '';
  const sender = process.env[senderKey]?.trim() || legacyDefault || required(senderKey);
  const senderReplyToKey = senderType === 'support' ? 'MAIL_REPLY_TO_SUPPORT' : senderType === 'admissions' ? 'MAIL_REPLY_TO_ADMISSIONS' : 'MAIL_REPLY_TO_NOREPLY';
  const configuredReplyTo = replyTo?.trim()
    || process.env[senderReplyToKey]?.trim()
    || process.env.MAIL_REPLY_TO?.trim()
    || '';
  const origin=(process.env.PUBLIC_WEB_URL || process.env.WEB_URL || '').replace(/\/$/,'');
  const safe=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const logo=origin.startsWith('https://') ? origin+'/images/pathway-logos/pathway-header.png' : '';
  if (!html) {
    const paragraphs=String(text||'').split(/\n{2,}/).map(part=>'<p style="margin:0 0 16px;line-height:1.75;color:#334155;font-size:15px">'+safe(part).replace(/\n/g,'<br>')+'</p>').join('');
    const image=logo?'<img src="'+safe(logo)+'" width="220" alt="University Pathway Educational Consult" style="display:block;width:220px;max-width:100%;height:auto;border:0;margin:0 0 18px">':'<div style="font-size:22px;font-weight:800;letter-spacing:-.5px;color:#fff">UNIVERSITY PATHWAY</div><div style="font-size:11px;letter-spacing:2px;color:#f2c36f;text-transform:uppercase;margin-top:4px">Educational Consult</div>';
    html='<!doctype html><html><body style="margin:0;padding:32px 12px;background:#f3f5fa;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;margin:0 auto;border-collapse:separate"><tr><td style="background:#111a43;padding:30px 34px 26px;border-radius:20px 20px 0 0;border-bottom:4px solid #c62839">'+image+'<div style="color:#cbd5e1;font-size:11px;letter-spacing:1.5px;text-transform:uppercase">Student &amp; Academic Services</div></td></tr><tr><td style="background:#fff;padding:34px 34px 28px"><div style="font-size:11px;font-weight:700;letter-spacing:1.5px;color:#c62839;text-transform:uppercase;margin-bottom:12px">Official communication</div><h1 style="margin:0 0 22px;color:#111a43;font-size:25px;line-height:1.25">'+safe(subject)+'</h1>'+paragraphs+'<div style="margin-top:28px;padding:16px 18px;background:#f7f8fc;border-left:3px solid #d5a75b;border-radius:8px;color:#475569;font-size:12px;line-height:1.7">For your security, use the official student portal to review account or application information. UPEC will never ask you to share your password or verification code.</div></td></tr><tr><td style="padding:22px 30px;background:#0b1538;border-radius:0 0 20px 20px;color:#cbd5e1;font-size:11px;line-height:1.8"><strong style="color:#fff">University Pathway Educational Consult</strong><br>23 Olaiya Street, Sawmill Garage, Ilorin, Kwara State.<br><span style="color:#94a3b8">This is an official automated message. Please do not reply directly to this email.</span></td></tr></table></body></html>';
  }
  const message = {
    from: { name: process.env.MAIL_FROM_NAME || 'University Pathway Educational Consult', address: sender },
    to,
    subject,
    ...(text ? { text } : {}),
    ...(html ? { html } : {}),
    ...(configuredReplyTo ? { reply_to: configuredReplyTo } : {}),
  };
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + required('RESEND_API_KEY'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: message.from.name + ' <' + message.from.address + '>',
      to: Array.isArray(to) ? to : [to],
      subject,
      ...(text ? { text } : {}),
      ...(html ? { html } : {}),
      ...(message.reply_to ? { reply_to: message.reply_to } : {}),
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof result.message === 'string' ? result.message : 'Resend rejected the email request';
    throw new Error('Email delivery failed (Resend HTTP ' + response.status + '): ' + detail);
  }
  return { messageId: result.id, accepted: Array.isArray(to) ? to : [to], rejected: [] };
}

// This module is server-only. Do not expose a public arbitrary-email endpoint.
// Supabase Auth confirmation/recovery emails still use Supabase's configured SMTP.
