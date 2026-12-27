# Media operations

The deployment is sized for small private libraries. One D1 database serializes writes. It has no automatic sharding or unlimited scale. Recheck measured load, service budgets, billing and legal requirements before opening registration at scale.

## Stored objects

- D1 holds owner, album, reservation, state, exact digest, storage receipts and private details. The digest is SHA-256 of concatenated lowercase hexadecimal SHA-256 checksums of ordered 8 MiB parts. This is compatible with existing transfers. Interpret it as an AlbumDays file identifier, distinct from the SHA-256 of the complete file.
- B2 holds the original under `originals/{id}` with a pinned version. Private R2 Standard holds `{id}/original`, `{id}/thumb`, `{id}/preview` and optionally `{id}/playback`. The upload endpoint verifies each part, writes a copy to each provider and records receipts before advancing the cursor. Finish verifies the ordered digest, exact original sizes and B2 version. An upload started on the previous build can finish with only B2. The repair task then copies it to R2.
- JPEG preview sizes are at most 640 and 1920 px on the long side. Browser decoders apply camera orientation. RAW uses a half-size LibRaw render. The decoder bridge is built from the locked package with static function bindings. The build fails if its expected glue changes. Check the CSP in a browser after any upgrade. See `/OneAlbum/codecs/notices/sources.txt` on a deployed build.
- Camera formats include HEIC, HEIF, DNG, ARW, CR2, CR3, NEF, NRW, ORF, RW2, RAF, PEF and SRW. Model support varies. The HEIF fallback is bounded at 80 MB and the RAW path at 120 MB. A failed decode retains a signature-checked original, sets a visible status and stores no fake image. An owner can regenerate the preview under File details on a compatible device. JPEG, PNG, GIF, WebP, AVIF and BMP use native decoders.
- MOV, MP4, M4V, MKV and WebM availability depends on actual codecs. The browser tries to make a small H.264 MP4 rendition with AAC for clips with audio. The budget is 65 seconds, 8 MiB of output, 45 seconds of conversion, up to 1280 by 720 or portrait equivalent. Playback falls back to the original. For longer clips, unsupported codecs and devices without encoders, ranged playback uses the original. This is not a multi-bitrate streaming service.
- Private notes, camera model, capture date and similarity fingerprints are owner-only fields. Original files may contain GPS coordinates or other metadata. Anyone with view permission can download originals. A collection guest sees the selected cover thumbnail. Signatures, private access, origin checks and content disposition reduce exposure. No antivirus or content moderation service is configured.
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

## Capacity controls

Album 1 GB. Account 2 GB and 10,000 files. Global originals 8 GB and derivatives 4 GB. Combined R2 reservation 9 GB. A reservation remains charged through purge. Global daily application limits include 5,000 pairs of preview writes, 11,500 mirror write units, 1,000 playback writes, 60,000 preview reads and 95,000 copy reads. Additional operations include recovery, object metadata and multipart cleanup. R2, D1 and Workers allowances are shared across the account. Keep Backblaze caps in place. Changes to limits, infrastructure or subscriptions require an approved budget.

## Verification

Use Node 24 or newer and install the locked dependencies. Run these checks serially from the repository root. Use localhost without production environment variables. Browser tests need Chromium on Linux or Edge on Windows. Only the optional cross-browser run requires Firefox and WebKit.

```sh
npm test
npm run cloud:check
npm run cloud:test
npm run cloud:build
npm run cloud:media
npm run cloud:catalog
npm run cloud:dry
npm run build
npm run e2e
```

`npm run cloud:media -- --all-browsers` uses Edge or Chromium, Firefox and WebKit. The fault-injection storage adapter is imported solely by local tests. It never enters the deployed bundle. The benchmark uploads 24 files from three guests, retries a failed store, checks owner sync and an interrupted ZIP, and resumes a 136 MB video after a reload. The catalog benchmark inserts 10,000 synthetic metadata rows in a disposable D1 database. It measures a full snapshot, a one-item update and a similarity scan. These runs do not measure Internet throughput or real device thermals.
