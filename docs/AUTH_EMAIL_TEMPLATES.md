# UPEC branded authentication email templates

These templates belong in **Supabase Dashboard → Authentication → Email Templates**. Supabase Auth sends signup confirmation and password recovery messages; the Express SMTP mailer does not override these templates.

## Brand system

- Primary navy: `#111A43`
- Crimson accent: `#C62839`
- Warm gold: `#D5A75B`
- Soft background: `#F7F8FC`
- Logo: `{{ .SiteURL }}/images/pathway-logos/pathway-header.png`

Use a verified sender configured in Supabase Auth SMTP settings. Keep the logo URL publicly accessible over HTTPS.

## Confirm signup

**Subject**

`Your verification code | University Pathway Educational Consult`

**HTML body**

```html
<div style="margin:0;padding:32px 12px;background:#F7F8FC;font-family:Arial,Helvetica,sans-serif;color:#111A43">
  <div style="max-width:620px;margin:0 auto;background:#fff;border-radius:20px;overflow:hidden;border:1px solid #e5e7eb">
    <div style="padding:30px 32px;background:#111A43;border-bottom:4px solid #C62839">
      <img src="{{ .SiteURL }}/images/pathway-logos/pathway-header.png" alt="University Pathway Educational Consult" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0">
      <p style="margin:16px 0 0;color:#D5A75B;font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase">Student &amp; Academic Services</p>
    </div>
    <div style="padding:34px 32px">
      <p style="margin:0 0 10px;color:#C62839;font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase">Welcome to UPEC</p>
      <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;color:#111A43">Verify your email address</h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.8;color:#475569">Thank you for creating your University Pathway account. Enter the verification code below to confirm your email address and continue setting up your student portal.</p>
      <div style="padding:22px 16px;text-align:center;background:#F7F8FC;border:1px solid #e5e7eb;border-radius:14px">
        <div style="font-size:11px;font-weight:bold;letter-spacing:1.5px;color:#64748b;text-transform:uppercase">Your verification code</div>
        <div style="margin-top:10px;font-size:36px;font-weight:800;letter-spacing:9px;color:#111A43">{{ .Token }}</div>
      </div>
      <p style="margin:22px 0 0;font-size:13px;line-height:1.7;color:#64748b">This code is private. Never share it with anyone, including someone claiming to be a member of UPEC staff. If you did not create this account, you can ignore this email.</p>
    </div>
    <div style="padding:22px 32px;background:#111A43;color:#cbd5e1;font-size:11px;line-height:1.8">
      <strong style="color:#fff">University Pathway Educational Consult</strong><br>
      23 Olaiya Street, Sawmill Garage, Ilorin, Kwara State, Nigeria<br>
      <span style="color:#94a3b8">Official automated account-security message.</span>
    </div>
  </div>
</div>
```

## Reset password

**Subject**

`Reset your password | University Pathway Educational Consult`

**HTML body**

```html
<div style="margin:0;padding:32px 12px;background:#F7F8FC;font-family:Arial,Helvetica,sans-serif;color:#111A43">
  <div style="max-width:620px;margin:0 auto;background:#fff;border-radius:20px;overflow:hidden;border:1px solid #e5e7eb">
    <div style="padding:30px 32px;background:#111A43;border-bottom:4px solid #C62839">
      <img src="{{ .SiteURL }}/images/pathway-logos/pathway-header.png" alt="University Pathway Educational Consult" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0">
      <p style="margin:16px 0 0;color:#D5A75B;font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase">Account security</p>
    </div>
    <div style="padding:34px 32px">
      <p style="margin:0 0 10px;color:#C62839;font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase">Password assistance</p>
      <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;color:#111A43">Reset your password</h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.8;color:#475569">We received a request to reset the password for your University Pathway account. Enter this one-time code on the password recovery screen to continue.</p>
      <div style="padding:22px 16px;text-align:center;background:#F7F8FC;border:1px solid #e5e7eb;border-radius:14px">
        <div style="font-size:11px;font-weight:bold;letter-spacing:1.5px;color:#64748b;text-transform:uppercase">Your recovery code</div>
        <div style="margin-top:10px;font-size:36px;font-weight:800;letter-spacing:9px;color:#111A43">{{ .Token }}</div>
      </div>
      <p style="margin:22px 0 0;font-size:13px;line-height:1.7;color:#64748b">If you did not request a password reset, ignore this message. Do not share this code with anyone. UPEC staff will never ask you for your password or recovery code.</p>
    </div>
    <div style="padding:22px 32px;background:#111A43;color:#cbd5e1;font-size:11px;line-height:1.8">
      <strong style="color:#fff">University Pathway Educational Consult</strong><br>
      23 Olaiya Street, Sawmill Garage, Ilorin, Kwara State, Nigeria<br>
      <span style="color:#94a3b8">Official automated account-security message.</span>
    </div>
  </div>
</div>
```

## Deployment checklist

1. Configure Supabase Authentication → SMTP Settings with a verified sender and secure SMTP credentials.
2. Paste the matching subject and HTML body into the Confirm signup and Reset password templates.
3. Confirm the logo URL resolves publicly over HTTPS in a private browser window.
4. Test signup, resend verification, OTP verification, password recovery and password update using a real inbox.
5. Keep authentication codes short-lived and rate-limited. Never place secrets or service-role credentials in the email HTML.
