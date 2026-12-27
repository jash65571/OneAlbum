# AlbumDays operations

The Worker serves static pages under `/OneAlbum/`, redirects the root there, and handles `/api/` on the same origin. No third-party session cookies, public storage buckets, cross-origin API permissions or image transformation subscription are required.

## Storage and permissions

- Hono checks the request origin and protects changes with an origin check and a custom header. Better Auth uses resident passkeys, mandatory user verification and a session cookie. The email column contains a server-generated internal identifier. There is no email or password sign-in. Session lifetime is 30 days. Reauthenticate within 15 minutes of sensitive account actions.
- Drizzle maps Better Auth and library records. D1 binds owners on every query. Atomic batches and SQL triggers enforce limits, stale selections and grant validity. The SQL files in `migrations/` are authoritative. Apply new numbered files in order. Keep deployed migrations immutable.
- A signed invitation grants only its album and role for at most 90 days. The client exchanges the URL fragment for a scoped, HttpOnly cookie. Collection links allow sending files and fetching the selected cover thumbnail. View links allow original downloads. The separate preview role returns metadata-filtered JPEG photos and video posters. Its cookie cannot request originals, playback files, private notes, filenames or contributor names. Hosts select a lifetime of 1, 7, 30 or 90 days for new invitations. Changing the selection leaves earlier links intact. Never log or share invitation tokens, session cookies, authentication payloads or recovery codes. A paused album blocks guest writes. Revocation and moving an album to Trash invalidate existing invitations.
- Browsers generate JPEG previews and compute SHA-256 part checksums. The Worker checks length, signatures and hashes, proxies bounded 8 MiB parts to private B2, verifies the stored size and version, then publishes private R2 thumbnails, previews and an independent copy of the original. Ranged downloads prefer the R2 copy and fall back to the pinned B2 version. See [media operations](MEDIA.md) for copy repair and budgets. Keep the B2 key restricted to the originals bucket. Files are private but the service processes them. Container signature checks are limited and do not constitute malware scanning.
- Optional approval holds keep new guest contributions private until explicitly released by the host. Never roll back to a build without the visibility checks once holds are in use.
- Visible libraries and invitations check revisions at 12-second intervals. Owner updates use indexed deltas. Initial loads, large updates and permanent removals use snapshots of 300 media records per page. Guest URLs are access grants. Do not publish test URLs in logs or issue trackers.
- Incomplete transfers resume on the original browser and expire after 24 hours of inactivity. The owner can cancel in Settings. Trash has no automatic expiration. Permanent removal revokes access and queues deletion of exact original versions, unfinished parts, R2 originals and derivatives. Cleanup runs after purge and every ten minutes. Failed cleanup retains the reservation and retries later. Watch for repeated `cleanup_retry` or `storage_response` events, storage growth without ready files and abandoned multipart uploads in B2. Never blindly empty a bucket to fix a failed job.

## Release

Use Node 24 with the lockfile and the repository's `cf` CLI. Authenticate a least-privilege Cloudflare account, verify the Workers subscription and shared usage, and check the existing D1 database and private R2 Standard bucket. Grant only the required deployment permissions. A dry run does not create resources.

| Variable | Source |
| --- | --- |
| `NEXT_PUBLIC_CLOUD_ORIGIN` | Exact HTTPS origin without a trailing slash. Currently https://albumdays.jash65571.workers.dev |
| `ALBUMDAYS_D1_ID` | The ID of the existing albumdays D1 database from the authorized account |
| `ALBUMDAYS_PREVIEWS` | Optional override for the existing albumdays-previews bucket |
| `ALBUMDAYS_CUSTOM_HOST`, `ALBUMDAYS_PREVIOUS_ORIGIN` | Set together during the domain move |
| `ALBUMDAYS_BILLING`, `ALBUMDAYS_STAFF_APPROVED` | Keep billing `off` and staff approval absent during the pilot. Both release checks default to locked. |
| `ALBUMDAYS_SECRETS_FILE` | Optional absolute path to a private, short-lived JSON file outside the checkout for secret provisioning or rotation |

The Worker secrets are `BETTER_AUTH_SECRET`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET` and `B2_REGION`. Provision all five together on the first deployment. Use a strong random authentication secret of at least 32 bytes. Preserve it across deployments and domain changes. Rotation invalidates sessions and guest grants. Secure backups of credentials separately. Never place private values in the public build, workflow output, source tree or shell history.

1. From the reviewed revision, run `npm ci`. On Linux install Playwright Chromium. Set the deployment environment in the authorized shell.
2. Use `npm run cloud:release` for a release. This runs tests, generates binding types, typechecks the Worker, builds and checks static content, validates resource bindings, dry-runs the package, applies D1 migrations, deploys without provisioning and probes the live routes. `npm run cloud:deploy` uses the existing build and checks it against the environment.
3. Retain a private pre-release D1 recovery bookmark. Check migration `0008_passkey_recovery.sql` before releasing the Worker. Verify sign-in, an isolated guest upload, preview and original access in separate sessions, an exact-byte original download, link revocation and permanent cleanup with disposable media. Confirm a new recovery code and replacement passkey with a disposable account. With both gates closed, set `ALBUMDAYS_CHECK_LOCKS=1` for `npm run cloud:health`. Confirm no private asset can be retrieved anonymously.
4. The cloud GitHub workflow uses read-only repository access and disposable test storage. Production publishing remains in the authenticated release environment. The Pages workflow publishes the compatibility site with `NEXT_PUBLIC_UPGRADE_ORIGIN`. Visitors with local records retain access. The `legacy=1` parameter forces the export route.

If a deployment fails, inspect the failing step. For an application regression, restore a known compatible Worker version and its matching assets through Cloudflare. Check migration compatibility first. A Worker rollback does not restore D1 or deleted media. For data incidents, pause writes and reconcile D1 recovery points with actual private storage versions before reopening access. Maintain separate backups of important originals.

## Capacity and costs

Free accounts allow up to 1 GB per album, 2 GB and 10,000 files per account, 1,000 albums and 500 circles. Shared limits are 8 GB of originals, 4 GB of derivatives and 9 GB in R2 including backup copies. The first limit reached stops reservations. Preview access is capped at 60,000 reads and 5,000 pairs of writes daily for the project. Authentication, file creation, owner writes and original downloads have additional rate limits. Providers can stop requests earlier. A failed transfer may temporarily count toward quota.

Keep the [Backblaze data caps](https://www.backblaze.com/docs/cloud-storage-data-caps-and-alerts) at zero dollars. Monitor [Workers](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/) usage across the entire account. The application cannot reserve an account-wide free allowance. Check remaining storage, operations and egress before onboarding a large event. Never enable billing or raise a limit without authorization.

See [commercial operations](COMMERCIAL.md) for migrations 0005 and 0006, staff enrollment, billing, storage reservations and incident recovery. Preserve PUBLIC_GUARD and keep BILLING_MODE off until approvals.


## Pilot release checks

A passing pilot build leaves sales and staff access locked. It does not authorize a public launch. Keep the provider origin until an owned domain, passkey migration and owner approvals are verified. Never use live customer media, signed invitations, support codes or provider credentials as test inputs.

- Run `npm run build` followed by `npm run e2e:cross -- --workers=2 --timeout=120000` for all three browser projects. Install Playwright Firefox and WebKit first. The Chromium project uses Edge on Windows, Chrome with ALBUMDAYS_CHROME=1, or Playwright Chromium elsewhere. The two additional public CI jobs cover Firefox on Linux and WebKit on macOS. Only Chromium exposes native drag dispatch through CDP. Other projects use real taps, synthetic drag events and selectable copy fallback. Mobile browser emulation is distinct from testing Safari or Android phones.
- Run `npm run cloud:check`, `npm run cloud:test`, `npm run cloud:build`, `npm run field:check` and `npm run cloud:journey` with one consistent origin. The journey decodes an actual guest QR export, routes it only to localhost, drops initial and later requests, uploads a metadata-free HEIC chart, verifies the decoded size and exact original, resets links and signs out across tabs. The 128 by 96 fixture is a generated SMPTE color bar frame encoded with x265, with no camera or participant data. The HEIF fallback uses a same-origin worker from the pinned codec. Each job releases its worker after decoding or timing out.
- Also run the transfer, event, limit, restore, catalog, operations and discovery checks listed in MEDIA.md and GROWTH.md. Run `npm run cloud:dry` before a deployment. A release operator must confirm the database, quota headroom, release origin, rollback compatibility and owner direction first. A green local run does not verify live Stripe, a staffed response, physical hardware, account ownership or legal readiness.
- Keep access checks server-side. The library header is only an additional consistency check against the authenticated session. Clients use a separate header for revision checks so the owner identifier stays out of request URLs. The old revision query still works. When testing account transitions, include a sign-out from another tab during a paginated read and revoke the guest link after verifying the original.

## Move to an owned domain

1. Validate the hostname, zone access and DNS records with the owner. Keep the current Worker, D1 ID, buckets and secrets. Preserve `/OneAlbum/` for links. See [Cloudflare custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
2. Set `ALBUMDAYS_CUSTOM_HOST` to the bare host, `NEXT_PUBLIC_CLOUD_ORIGIN` to its HTTPS origin and `ALBUMDAYS_PREVIOUS_ORIGIN` to the current Workers origin. Keep all three in future releases. The configuration keeps workers.dev enabled and the API restricts origins to this pair. Build and deploy. Verify DNS, TLS, static routing, generated canonical tags, sitemap, both origins and old QR links.
3. Because [WebAuthn credentials are scoped to a relying party](https://www.w3.org/TR/webauthn-3/), sign in on the previous address, save a fresh recovery code, then use it on the new address. This creates a new passkey for the same library, removes old passkeys and signs out previous sessions. Save another recovery code and enroll any additional passkeys. Do not create a second account to migrate.
4. Update the public links, both GitHub workflow origins and the Pages handoff after verification. New QR codes use the primary origin. Existing cloud invitations can be opened on the previous host until expiration or revocation. Keep the old site available for account access and browser exports.
