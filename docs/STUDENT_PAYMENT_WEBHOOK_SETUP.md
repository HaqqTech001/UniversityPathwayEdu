# Student online payments: webhook and environment setup

This project currently uses the Bachs hosted-checkout integration in `apps/api/src/bachs-payments.js`. The payment provider is deliberately not named in the student-facing checkout interface.

## 1. Configure API environment variables

Set these on the **API server deployment**, not in the web app:

| Variable | Value |
|---|---|
| `BACHS_API_KEY` | Secret API key copied from the Bachs merchant dashboard (use the test key in test mode and live key in production). |
| `BACHS_WEBHOOK_SECRET` | Signing secret generated/displayed for the webhook endpoint in the Bachs merchant dashboard. This is distinct from the API key. |
| `STUDENT_APP_URL` | Public origin of the student portal, e.g. `https://students.example.com`, without a trailing slash. |
| `WEB_APP_URL` | Optional fallback for `STUDENT_APP_URL`; set only if the deployment uses this existing variable. |

Do not commit real credentials. Do not use `VITE_` prefixes for either secret. Never expose these values in browser JavaScript, frontend environment variables, logs, screenshots, or support messages.

The API already requires its existing server variables too: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `OTP_SECRET`, `AUTH_PASSWORD_PEPPER`, and mail configuration (`MAIL_FROM`, `MAIL_PROVIDER`, and the matching SMTP/Gmail credentials). Use the deployment's existing correct values; do not rotate or replace them as part of payment setup.

## 2. Register the webhook in the provider dashboard

Create a webhook pointing to:

```
https://YOUR-API-DOMAIN.example/api/webhooks/bachs
```

- Use HTTPS and the publicly reachable API host (not the student website host unless both serve the API).
- Subscribe to the successful collection/payment event: `collection.succeeded`.
- If the dashboard offers additional payment lifecycle events, they may be subscribed for monitoring, but only `collection.succeeded` currently posts to the payment ledger.
- Copy the webhook signing secret from that webhook configuration into `BACHS_WEBHOOK_SECRET`.
- Save the webhook and use the dashboard's test delivery facility if available.

The Express route is registered before `express.json()` and uses `express.raw({ type: 'application/json' })`. Keep it that way: signature verification needs the original, unmodified request bytes. Do not put JSON parsing, body rewriting, a proxy transform, or a different webhook route in front of it.

## 3. What the webhook does

1. The signed webhook is verified using the Bachs SDK and `BACHS_WEBHOOK_SECRET`.
2. The handler resolves the checkout attempt using the attempt ID in metadata, the immutable UPEC reference, or the provider checkout ID.
3. It accepts only a `collection.succeeded` event with `status === 'SUCCEEDED'` and `currency === 'NGN'`.
4. The database function checks the event ID for duplicate delivery, locks the checkout attempt and invoice, verifies the exact amount, and records the payment in the existing registration/monthly payment ledger.
5. Unknown attempts, non-NGN events, or suspicious status/amount conditions are parked or marked for finance review rather than silently marking an invoice paid.

A webhook may be delivered more than once. The event ID and database transaction are used for idempotency. The student returning to `/portal/payments` is **not** proof of payment; only a verified webhook/ledger update confirms settlement.

## 4. Deploy and test checklist

- Apply `apps/api/migrations/20261206_bachs_dual_payment.sql` to the correct Supabase project before enabling online checkout. Confirm both `upec_bachs_checkout_attempts` and `upec_bachs_webhook_events`, and the `upec_process_bachs_payment` function exist.
- Set the three required payment variables on the API service, then redeploy/restart the API.
- Confirm the API health endpoint responds: `https://YOUR-API-DOMAIN.example/health`.
- In the provider dashboard, send a signed test webhook and confirm the endpoint returns HTTP 200 (or HTTP 202 when intentionally parked for finance review).
- Make a low-value test-mode checkout. Confirm a pending attempt is created, the signed success webhook is received, exactly one ledger payment is inserted, and the correct invoice balance/status changes.
- Replay the same event and confirm no duplicate payment is inserted.
- Test a cancelled checkout and confirm the invoice remains unpaid.
- Test an amount mismatch or unsupported currency in the provider's test facility and confirm the attempt is routed to review rather than paid.
- Before live use, replace test credentials with live credentials, configure the live webhook separately, and run a controlled low-value production payment with finance reconciliation.

## 5. Important operational notes

- Keep the API key and webhook secret separate. Rotate them immediately if exposed.
- Do not manually mark invoices paid based only on a browser redirect, screenshot, email, or student claim.
- Monitor API logs for `Bachs webhook processing failed`; investigate repeated HTTP 500 deliveries because the provider may retry.
- The handler currently expects the provider SDK to expose the raw webhook event and fields documented by the installed `@bachs/sdk` version. Confirm the event shape against the merchant dashboard's current webhook documentation/test payload before production rollout.
- The current student checkout offers NGN card and NGN bank transfer methods. A payment attempt is created before the provider session, so finance should periodically review old pending attempts and reconcile them against provider records.
