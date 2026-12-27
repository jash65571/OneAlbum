# Operating AlbumDays

## Release boundary

This release keeps payments and staff access locked independently. No payment or staff action is enabled by enrolling an account. Account, export, support and safety functions run independently. Nothing in the public repository grants access to staff or production credentials. Admin HTML is a public static shell with no embedded records. Every staff API needs an authorized passkey session. The API and static pages must be served from the same trusted origin. Keep migrations 0005 through 0008 together, preserve all existing binding identities and check the 10-minute heartbeat after deployment. Never roll back to an older Worker that ignores restrictions or holds. For a regression disable affected features with the emergency controls, keep the current access checks and roll forward.

## Free pilot guardrails

Leave `ALBUMDAYS_STAFF_APPROVED` unset and `ALBUMDAYS_BILLING` off. The Worker enforces the staff lock before consulting the roles table, even for existing operators. No Stripe secret is bound in a locked build. The pilot health probe checks the effective flags at runtime. GitHub checks both the probe and unstaffed support status. If either fails, review the deployment first. Only change those expectations during an explicitly authorized transition. Never relax the guard to silence an alert.

Support requests are retained in an unmonitored queue. Guests should contact the host directly for urgent issues. Access codes are confidential. Signed-in users can review recent sign-ins and account security changes under Passkeys and signed-in devices. The history requires a recent sign-in and shows up to 20 action names and local times. It omits IP addresses, support text, internal references and session secrets. Recovery codes are consumed in the same database transaction that persists a verified replacement key.

## Operator enrollment

This procedure is for a future, explicitly approved release. A separate release must bind `ALBUMDAYS_STAFF_APPROVED` to the exact HTTPS origin after authorization and update the availability check for that release. A role alone cannot open the dashboard.

Use a dedicated account with a verified, independently recorded account reference. In Settings, add a second passkey on another device first. Check sign-in from both. Copy the account reference shown in Settings. Do not use a display name, a guest name, an email, a recovery code or the first database row as proof of identity. A separate authorized database operator must verify the reference with the account holder outside the support channel. The web dashboard has no grant or impersonation function.

Use a parameterized query through an authorized D1 client. Bind the verified UUID twice. Exactly one row must be inserted.

```sql
INSERT INTO staff(owner,role,since)
SELECT id,'admin',unixepoch()*1000 FROM user
WHERE id=? AND restricted=0 AND (SELECT count(*) FROM passkey WHERE userId=?)>=2;
```

Revoke with `DELETE FROM staff WHERE owner=?`. Revoke before changing a role. Enrollment clears existing recovery codes. Revocation invalidates previous sessions. Sign out and back in, then follow Operations from Settings. Staff access lasts 10 minutes from authentication. Before a domain move remove staff access, use the recovery migration in CLOUD.md and reverify both keys before re-enrolling. No named staff are shipped. Until at least one verified operator is enrolled, support is a queue with no human coverage. Do not advertise response times. Check overdue cases and enable private failure notifications on the availability workflow.

| Role | Granted scope |
| --- | --- |
| support | Account and album references and counters, requests and replies |
| safety | Abuse, copyright and appeal cases, restrictions, access revocation, holds and security counters |
| finance | Account references, billing and refund cases, payment history, reconciliation, renewal cancellation and remaining-balance refunds |
| admin | All of the above plus audit history, stuck storage jobs and emergency switches |

Staff actions require a reason where applicable. Use a case reference only. Do not enter names, card data, media links or secrets. Staff cannot see original files, passwords, passkey material, private notes or invitation signatures through Operations. The staff UI has no permanent media deletion button. Use Quarantine on reported media to block guest access to the matching content identifier in the same library. Safety holds are distinct from host approvals. Releasing a hold restores only the visibility otherwise allowed. Freeze an album or restrict an account to stop broader sharing. Both rotate invitations. Release does not make old invitations valid again. A host can still remove and export originals. Escalate credible threats and illegal content through approved legal and safety procedures without copying materials into tickets. Verify obligations for preservation and reporting locally before launch.

## Billing release gates

The server uses Stripe SDK 23.4.0, API version 2026-12-16.endive. Checkout and the customer portal are hosted by Stripe. Card numbers do not pass through AlbumDays. Use a dedicated sandbox and dedicated test identities. Do not reuse live customer records or switch a database between Stripe accounts. Keep live and sandbox data separate. No tests in the repository send payments or provision Stripe resources.

| Lookup in configuration | USD | Period | Library | Album |
| --- | ---: | --- | --- | --- |
| Free | 0 | None | 2 GB | 1 GB |
| plus_month | 4 | Month | 4 GB | 2 GB |
| plus_year | 36 | Year | 4 GB | 2 GB |
| studio_month | 7 | Month | 5 GB | 3 GB |
| studio_year | 66 | Year | 5 GB | 3 GB |
| event | 6 | Single 30-day pass | 3 GB | 2 GB in the chosen album, 1 GB elsewhere |

These are proposed prices, stored in components/plans.ts. All tiers keep the same 1 GB file, 10,000 file, 1,000 album and 500 circle ceilings. One open plan or pass per user. Verified paid time determines access. Expiry and payment problems do not delete originals. The admission check budgets up to 5 GB of originals for each open subscription including potential upgrades or 3 GB for a pass. It includes pending checkouts. The service has only 8 GB of originals and 9 GB combined R2 capacity. In an empty deployment even two subscriptions cannot fit. Derivatives, churn, shared traffic and other limits can still block uploads. Do not sell at scale or promise guaranteed capacity with these limits.

1. In the Stripe sandbox, create the five USD prices above, with separate Plus and Studio products. Set one unit, no trials, discounts, metering or adjustable quantities. Configure the portal to allow invoices, card changes, cancellation at period end and price changes across those four subscription prices. Invoice upgrades immediately and schedule decreasing amounts or shorter intervals for period end. Check tax, currency, consumer notices and supported markets separately. Do not enable paid add-ons.
2. Configure an account-level snapshot webhook on the exact primary HTTPS origin at `/api/stripe/webhook` using the pinned version. Subscribe to checkout.session.completed, checkout.session.expired, checkout.session.async_payment_failed, checkout.session.async_payment_succeeded, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid, invoice.payment_failed, invoice.payment_action_required, charge.refunded, refund.updated, refund.failed, charge.dispute.created, charge.dispute.updated and charge.dispute.closed.
3. In private release storage only, add the Worker secret STRIPE_CONFIG as a JSON string. It contains key, hook, portal, prices (object mapping the five configuration identifiers to their Stripe Price IDs), and testers (an array of one to 25 approved account UUIDs for test mode). Use scoped credentials for Checkout, customer creation, portal sessions, subscriptions, refunds, price, charge, invoice payments, intent, dispute, endpoint and configuration reads as required. Restrict access and rotate compromised credentials. Keep ALBUMDAYS_SECRETS_FILE outside the repository. It contains the existing five secrets and STRIPE_CONFIG. Never log this file, persist secrets in code or use production values in CI.
4. Set ALBUMDAYS_BILLING to test only in an isolated test environment with its own database and buckets. Run `npm run stripe:check` to validate prices, portal and destination. Deploying with billing enabled repeats the read-only preflight. Billing off uses no Stripe secrets and the endpoints reject checkout and portal access. The live build additionally requires ALBUMDAYS_SALES_APPROVED matching the exact origin. Only the owner can approve sales after the remaining gates. Never use a mode switch to suspend purchases for existing subscribers. Use the Checkout switch and keep reconciliation running.
5. In the sandbox, use Stripe test payment methods and test clocks to verify identity, authentication challenges, declined payment, success, webhook retries, delayed events, invoices, receipts, renewals, proration, scheduled changes, immediate termination, expiration, past due handling, cancellation, refunds, disputes and reactivation. Verify webhook delivery against the actual signing secret. A passing fixture test or preflight does not establish end-to-end payment acceptance.

## Incident handling

- A return URL cannot grant paid storage. Webhooks validate the raw body and signed timestamp, enforce mode and replay checks and read current Stripe objects under a per-order lease. Stripe failures get a retryable response. Scheduled reconciliation retries up to three due orders per tick. A signed event arriving during an update may need another delivery. Retry a single order from Operations before changing anything manually. Check the remote source of truth before repeating financial actions. Never update plan flags by hand.
- A payment dispute suspends current disputed benefits. Review the deadline and submit evidence only in Stripe using an authorized finance account. Monitor refunds through completion. The dashboard refunds the remaining charge balance. Use Stripe for partial adjustments, exceptions and financial records that have been detached from deleted accounts. A refund does not cancel renewal. Handle cancellation separately on request.
- Unresolved requests over 24 hours, three consecutive reconciliation failures on an open purchase or repeated security errors affect the maintenance heartbeat. Three unhealthy runs, a missing pulse over 35 minutes, high sustained byte usage or three stuck storage attempts trip the binary HTTP health probe. GitHub checks it twice an hour. Inspect Operations, the current version and provider status. A failed health check is a signal, not an automatic shutdown. The alert does not guarantee that anyone received it. A scheduled retry may still be limited by the provider.
- Pause uploads or sharing as appropriate. Pause checkout and separately expire outstanding Stripe sessions. Keep access to downloads and cancellation. Rotate compromised keys in private storage. Preserve minimal incident records, assess applicable notification deadlines with counsel, and verify the recovery in an isolated environment. For a database restore replay subsequent erasures, revoked grants, moderation actions, refunds and cancellation events before reopening access. See MEDIA.md for object recovery. Do not restore deleted data into a live library.
- Account deletion requires a recent passkey, confirmation, file cleanup and resolution of open Checkout or subscription records. After scheduling cancellation, the owner may end paid access immediately if needed. Remove any staff grant first. The service removes local access, linked tickets, account records and the local customer mapping. Retained order and payment references are pseudonymous. Handle provider records and legally required retention separately. Restore windows can outlast deletion.
- Cleanup is bounded. Closed support cases expire after 90 days and other inactive cases after a year. Security counters last 30 days, webhook receipts 35 days and audit entries 180 days. Closed orders without payments expire after 90 days. Closed financial records expire after seven 365-day years. Validate retention and any legal hold obligations before accepting payments. Never rely on D1 as a tamper-proof archive.
- Watch the Workers, D1, R2 and B2 account dashboards. The edge limiter absorbs bursts at public entry points. Shared D1 counters and atomic SQL limits provide separate application controls. Neither guarantees a zero balance. Account-wide spending policies can affect unrelated Workers and need separate approval.

## Repeatable checks

Use Node 24 and the locked packages. Follow MEDIA.md and also run `npm run cloud:operations` after the cloud build. The signed billing contract tests run in disposable workerd with a strictly local outbound adapter. The operations browser drill uses only virtual local authenticators. No screenshots or test profiles should be committed. The credentials-free Pages workflow, API probes and cloud workflow are separate from production publishing.
