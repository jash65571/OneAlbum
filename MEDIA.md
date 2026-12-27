# Media operations

The deployment is sized for small private libraries. One D1 database serializes writes. It has no automatic sharding or unlimited scale. Recheck measured load, service budgets, billing and legal requirements before opening registration at scale.

## Stored objects

- D1 holds owner, album, reservation, state, exact digest, storage receipts and private details. The digest is SHA-256 of concatenated lowercase hexadecimal SHA-256 checksums of ordered 8 MiB parts. This is compatible with existing transfers. Interpret it as an AlbumDays file identifier, distinct from the SHA-256 of the complete file.
- B2 holds the original under `originals/{id}` with a pinned version. Private R2 Standard holds `{id}/original`, `{id}/thumb`, `{id}/preview` and optionally `{id}/playback`. The upload endpoint verifies each part, writes a copy to each provider and records receipts before advancing the cursor. Finish verifies the ordered digest, exact original sizes and B2 version. An upload started on the previous build can finish with only B2. The repair task then copies it to R2.
- JPEG preview sizes are at most 640 and 1920 px on the long side. Browser decoders apply camera orientation. RAW uses a half-size LibRaw render. The decoder bridge is built from the locked package with static function bindings. The build fails if its expected glue changes. Check the CSP in a browser after any upgrade. See `/OneAlbum/codecs/notices/sources.txt` on a deployed build.
- Camera formats include HEIC, HEIF, DNG, ARW, CR2, CR3, NEF, NRW, ORF, RW2, RAF, PEF and SRW. Model support varies. The HEIF fallback is bounded at 80 MB and the RAW path at 120 MB. A failed decode retains a signature-checked original, sets a visible status and stores no fake image. An owner can regenerate the preview under File details on a compatible device. JPEG, PNG, GIF, WebP, AVIF and BMP use native decoders.
- MOV, MP4, M4V, MKV and WebM availability depends on actual codecs. The browser tries to make a small H.264 MP4 rendition with AAC for clips with audio. New transfers commit all original parts before starting optional encoding. Short clips up to 65 seconds have an 8 MiB output ceiling. Longer clips up to ten minutes can use up to 64 MiB in verified 8 MiB chunks, bounded by the original size. Encoding targets a fast-start MP4 up to 1280 by 720 or its portrait equivalent. Conversion has a 45 to 180 second execution budget. Data Saver, 2G hints and limited reported memory disable the longer path. Partial playback reservations are released on cleanup or successful original-only publication. Playback falls back to the original. For longer clips, unsupported codecs and devices without encoders, ranged playback uses the original. This is not a multi-bitrate streaming service.
- Private notes, camera model, capture date and similarity fingerprints are owner-only fields. Original files may contain GPS coordinates or other metadata. Anyone with view permission can download originals. A collection guest sees the selected cover thumbnail. Signatures, private access, origin checks and content disposition reduce exposure. New uploads require compatible media extensions and signatures. Download and ZIP names are separately normalized. No antivirus or automated content classification service is configured.
- Owners can turn on Review guest uploads. The hold is assigned in the database write that publishes a guest file. Approved and held files are separate from Trash state. Only the owner can retrieve a held item, even if it is selected as a cover. Approval targets an exact selection in one album and rejects stale or mixed batches. Turning review off leaves earlier holds in place. Guest revision tags change with the album feed, excluding unrelated owner edits.
- The Similar filter combines exact digests and a 64-bit difference hash with a mean-color threshold. Video matching uses a frame and duration. Some matches can be missed or incorrect. Earlier uploads without fingerprints have exact matching only. No automatic deletion.

## Lifecycle and recovery

1. The browser retains an upload secret per album and digest. Keep the original file. After reload, reselect it in the original browser. The queue pauses and retries transient failures, including short rate-limit windows. Unfinished reservations expire after 24 hours without progress. The account owner can discard a pending transfer in Settings.
2. Trash retains items until explicit deletion. A purge first revokes reads. On cleanup, B2 versions and multipart uploads, R2 objects and pending multipart uploads are removed before D1 releases quota. Six ready-to-delete jobs run per cleanup invocation. Failures retry after 30 minutes. The ten-minute schedule also expires old sessions and counters. Avoid blanket bucket cleanup.
3. Each tick attempts up to three R2 repairs, capped at 1 GB of B2 reads per UTC day. The repair job verifies the copied digest before marking a second copy healthy. One additional scheduled check inspects an existing file, prioritizing recovery. A missing pinned B2 version triggers reconstruction from the matching R2 original with at most four 8 MiB parts per invocation. Missing preview data is flagged for owner repair. A missing playback object disables that rendition. An audit is staggered, with a minimum of 24 hours between successful checks of the same record. A large backlog takes longer.
4. In D1, `mirrored=0` means waiting for R2, `1` means both copies recorded, and `2` means B2 needs repair. Use the read-only query below. Inspect aggregate counts only. Repeated `cleanup_retry`, `storage_response`, `mirror_repair_retry`, `media_audit_retry` or `derivative_missing` events warrant investigation. Worker logs are sampled. No external alert service is enabled. If both copies fail, restrict writes, preserve all versions, check provider status and restore from an independent export. Never republish a purged file during a restoration.
5. D1 Time Travel covers database metadata. An operator must reconcile the recovery point with actual bucket versions, deletions, grants and sessions before reopening writes. Avoid restoring the production database as a test. A dual write protects against one provider losing an object. It does not protect against an authorized permanent purge, a common credential compromise or simultaneous loss. Keep independent offline exports.

```sql
SELECT state, mirrored, count(*) AS files, sum(size) AS bytes,
       sum(failed) AS without_preview
FROM media GROUP BY state, mirrored;
SELECT originals, previews, originals+previews AS r2_reserved FROM capacity;
```

## Offline restoration and monitoring

- In cloud Settings, select Export library. Choose Password-protect this backup for a protected archive or leave it off to create a readable file. It includes verified originals, Trash, favorites, notes, circle membership, preferences, custom covers, approval state and host preferences. Do not commit this file or send it through a public link. Store it on a protected device separate from the online account. There is no background access to local storage. Repeat the export as the collection changes.
- Protected backups wrap the complete v2 archive. Each export derives a new AES-256-GCM key with PBKDF2-SHA-256, 600,000 iterations, a random 32-byte salt and an NFC password of at least 12 characters. Each 4 MiB frame authenticates the 64-byte header, uses a random per-file nonce prefix and a unique frame index, and has a 16-byte tag. Length is visible. The browser verifies the contents locally before offering import. The service cannot reset the backup password. Keep it in a password manager separate from the archive. This protection applies to library archives only. JSON account data, original downloads and ZIPs are readable.
- The v2 format has a fixed header, a SHA-256 checksum of the JSON manifest, and a digest per original. These detect damage. Only import trusted archives. Select Choose backup to verify before importing. The v1 browser format still checks file lengths. A restore reuses the archive's own IDs when retrying. A different archive makes separate copies. Restoring can consume quota. Access credentials, sessions and invitations are never restored. Verify a representative download and issue fresh invitations.
- The scheduled Worker records completion every ten minutes. The public health probe returns only a boolean. It fails before the first pulse, after 35 minutes without a pulse, after three unhealthy runs, or for a file with three outstanding cleanup or storage errors. Sustained usage above 90% of a shared byte allowance also fails it. A failed check does not disable the site. The public GitHub workflow checks availability, privacy headers, the private library boundary, the pilot locks, inbox status and this pulse twice hourly. Use the Actions tab and enable failure notifications for the repository. Scheduled actions can be delayed or disabled after 60 days of inactivity. No external paging subscription is configured.
- On failure, examine the aggregate queries below and the events above before acting. Verify the current version and scheduler. For a storage outage keep both copies and existing caps. Wait for a successful retry before closing an incident. Review holds and safety restrictions require the current access checks. Use a release compatible with migration 0008. Older Workers omit the independent staff lock and the passkey replacement checks.

```sql
SELECT checked, completed, failures FROM maintenance;
SELECT state, mirrored, count(*) FROM media WHERE retries>=3 GROUP BY state, mirrored;
```

## Capacity controls

Free plan limits are 1 GB per album and 2 GB per account. See COMMERCIAL.md for paid reservations. All accounts have a 10,000 file limit. Global originals 8 GB and derivatives 4 GB. Combined R2 reservation 9 GB. A reservation remains charged through purge. Global daily application limits include 5,000 pairs of preview writes, 11,500 mirror write units, 1,000 playback writes, 60,000 preview reads and 95,000 copy reads. Additional operations include recovery, object metadata and multipart cleanup. R2, D1 and Workers allowances are shared across the account. Keep Backblaze caps in place. Changes to limits, infrastructure or subscriptions require an approved budget.

## Verification

Use Node 24 or newer and install the locked dependencies. Run these checks serially from the repository root. Use localhost without production environment variables. Browser tests need Chromium on Linux or Edge on Windows. Only the optional cross-browser run requires Firefox and WebKit.

```sh
npm test
npm run cloud:check
npm run cloud:test
npm run cloud:build
npm run cloud:restore
npm run cloud:media
npm run cloud:event
npm run cloud:limit
npm run cloud:catalog
npm run cloud:dry
npm run build
npm run e2e
```

`npm run cloud:media -- --all-browsers` uses Edge or Chromium, Firefox and WebKit. The fault-injection storage adapter is imported solely by local tests. It never enters the deployed bundle. The benchmark uploads 24 files from three guests, retries a failed store, checks owner sync and an interrupted ZIP, and resumes a 136 MB video after a reload. The catalog benchmark inserts 10,000 synthetic metadata rows in a disposable D1 database. It measures a full snapshot, a one-item update and a similarity scan. The restore drill checks layout and automated WCAG A and AA rules for guest review and restored settings at four viewport sizes. It exports, discards the source sessions, D1 and both disposable stores, then checks a clean import, damage detection and replay. The event test starts 48 independent guest clients on localhost. The limit test uses a sparse 1 GB MP4, checks part hashes at the storage adapter and streams back the entire R2 original. Allow a few GB of local temporary disk space. These runs do not measure Internet throughput or real device thermals. While the repository is public, the cloud checks workflow also runs the browser regressions, three-engine interruption benchmark, concurrent upload test and full-size transfer on standard hosted runners. These jobs use disposable localhost data without provider credentials. To run the live read-only probes, set NEXT_PUBLIC_CLOUD_ORIGIN to the verified HTTPS origin and run npm run cloud:health.
