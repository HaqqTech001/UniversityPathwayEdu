import test from 'node:test';
import assert from 'node:assert/strict';
import { sendEmail, getMailer } from '../src/mail.js';

const envKeys = [
  'MAIL_PROVIDER', 'RESEND_API_KEY', 'MAIL_FROM', 'MAIL_FROM_NOREPLY',
  'MAIL_FROM_SUPPORT', 'MAIL_FROM_ADMISSIONS', 'MAIL_FROM_NAME',
  'MAIL_REPLY_TO', 'MAIL_REPLY_TO_NOREPLY', 'MAIL_REPLY_TO_SUPPORT',
  'MAIL_REPLY_TO_ADMISSIONS',
];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
const originalFetch = globalThis.fetch;

function configure() {
  process.env.MAIL_PROVIDER = 'resend';
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.MAIL_FROM = 'noreply@pathwayeduconsult.com';
  process.env.MAIL_FROM_NOREPLY = 'noreply@pathwayeduconsult.com';
  process.env.MAIL_FROM_SUPPORT = 'support@pathwayeduconsult.com';
  process.env.MAIL_FROM_ADMISSIONS = 'admissions@pathwayeduconsult.com';
  process.env.MAIL_FROM_NAME = 'University Pathway Educational Consult';
  process.env.MAIL_REPLY_TO = 'support@pathwayeduconsult.com';
  process.env.MAIL_REPLY_TO_NOREPLY = 'support@pathwayeduconsult.com';
  process.env.MAIL_REPLY_TO_SUPPORT = 'support@pathwayeduconsult.com';
  process.env.MAIL_REPLY_TO_ADMISSIONS = 'admissions@pathwayeduconsult.com';
}

test('Resend sender identities and reply-to routing', async t => {
  configure();
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options, body: JSON.parse(options.body) });
    return { ok: true, status: 200, json: async () => ({ id: 'email_test_id' }) };
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  await sendEmail({ to: 'student@example.com', subject: 'OTP', text: 'Code', sender: 'noreply' });
  await sendEmail({ to: 'student@example.com', subject: 'Support', text: 'Help', sender: 'support' });
  await sendEmail({ to: 'student@example.com', subject: 'Admission', text: 'Update', sender: 'admissions' });

  assert.equal(requests.length, 3);
  assert.match(requests[0].body.from, /<noreply@pathwayeduconsult\.com>$/);
  assert.equal(requests[0].body.reply_to, 'support@pathwayeduconsult.com');
  assert.match(requests[1].body.from, /<support@pathwayeduconsult\.com>$/);
  assert.equal(requests[1].body.reply_to, 'support@pathwayeduconsult.com');
  assert.match(requests[2].body.from, /<admissions@pathwayeduconsult\.com>$/);
  assert.equal(requests[2].body.reply_to, 'admissions@pathwayeduconsult.com');
  assert.equal(requests[0].url, 'https://api.resend.com/emails');
});

test('custom HTML is passed through unchanged, including angle brackets and entities', async t => {
  configure();
  const html = '<p>Use &lt;code&gt; and &amp; safely</p>';
  let body;
  globalThis.fetch = async (_url, options) => {
    body = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ id: 'email_html_test' }) };
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  await sendEmail({ to: 'student@example.com', subject: 'HTML', html });
  assert.equal(body.html, html);
});

test('rejects unsupported sender identities', async () => {
  configure();
  await assert.rejects(
    sendEmail({ to: 'student@example.com', subject: 'Bad', text: 'Body', sender: 'unknown' }),
    /Unsupported email sender/
  );
});

test('getMailer requires Resend configuration', () => {
  configure();
  assert.deepEqual(getMailer(), { provider: 'resend' });
});
