# AlbumDays

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-dark-theme.svg">
  <img width="300" src="public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-light-theme.svg" alt="AlbumDays">
</picture>

[Open AlbumDays](https://albumdays.jash65571.workers.dev/OneAlbum/) · [Export your original browser library](https://jash65571.github.io/OneAlbum/library/?view=settings&legacy=1#transfer)

AlbumDays collects original guest photos and videos with QR invitations. A Cloudflare Worker serves the app and its Hono API together. A separate GitHub Pages build keeps earlier browser libraries accessible for export. The public repository contains code, brand assets and example photography. Private libraries and credentials stay outside the repository.

## Free tools for event hosts

[Make a photo sign](https://albumdays.jash65571.workers.dev/OneAlbum/guides/photo-qr-sign/?via=directory) · [Check the printed QR code](https://albumdays.jash65571.workers.dev/OneAlbum/guides/qr-code-checker/?via=directory) · [Plan photo and video storage](https://albumdays.jash65571.workers.dev/OneAlbum/guides/event-photo-storage/?via=directory)

[Watch the walkthroughs](https://albumdays.jash65571.workers.dev/OneAlbum/watch/wedding-photo-qr-code/?via=directory) · [Download the event kit](https://albumdays.jash65571.workers.dev/OneAlbum/guides/event-printables/?via=directory) · [Resources for event teams](https://albumdays.jash65571.workers.dev/OneAlbum/guides/partners/?via=directory)

## Brand assets

The [original logo kit](public/brand/AlbumDays-Ultra-HD/) is the single source for all 82 images. The [brand kit page](https://albumdays.jash65571.workers.dev/OneAlbum/brand-kit/) offers individual files and a ZIP with the original guide. Keep the masters intact. The large PNGs, including 8K and 16K artwork, only load on request.

- `app/artwork.tsx` reads the outlined symbol and lettering from the two currentColor SVG masters at build time. `components/brand.tsx` composes them at compact and primary proportions. The letter bodies align with the center of the symbol, with space below the baseline for the y. Use the compact version in navigation and on paper, and the primary version in the footer. Inherit the surrounding ink and keep the photo-driven palette.
- Tab icons use the browser color scheme independently of the site appearance setting. Each uses a contrasting rounded backing around the supplied 96 px symbol. The manifest uses opaque Android icons and a scalable maskable icon. Apple touch icons are provided in both themes. Legacy icon URLs point to the current kit.
- General public cards use the light 4K preview. Guides use original editorial cards. Films have matching posters and caption tracks. The library and guest routes use a generic dark 4K preview and stay out of the sitemap. Never include a user’s photo, title or signature in social metadata.
- Use the spelling AlbumDays in copy and accessible names. Keep em dashes out of published copy, including metadata. Personal filenames, titles and file contents belong to their owners and are preserved.

Keep the existing `/OneAlbum/` GitHub Pages path, `onealbum-v1` IndexedDB name and storage keys when updating the branding. Existing invitations, bookmarks and browser libraries depend on them.

## Two builds

Use Node 24 and `npm ci`. Use `npm run dev` at `http://localhost:3000/OneAlbum/` to work on the browser library. The static export uses `npm run build` and `node tests/serve.cjs`. The existing Playwright suite uses Edge on Windows or Chromium with `CI=true`. Run `npm test` and `npm run e2e` after a static build.

The cloud build uses `npm run cloud:check`, `npm run cloud:test`, `npm run cloud:build` and `npm run cloud:dry`. Install Chromium with `npx playwright install chromium` on Linux. The tests use real WebAuthn ceremonies with isolated virtual authenticators, local workerd and disposable D1 databases. No storage keys are needed. The cloud build targets localhost unless you supply the deployment origin. The build script packages the Next.js export and Hono Worker together. The static server alone cannot run the API.

[Operations and domain migration](CLOUD.md) covers the production build, secrets, rollback and access. See [media operations](MEDIA.md) for limits, recovery, diagnostics, decoder support and reproducible benchmarks.

[Commercial operations](COMMERCIAL.md) covers billing gates, the signed webhook, support, reviewer permissions, retention, incidents and extra checks. Free access is independent of Stripe. Sales default to off.

[Field guide](https://albumdays.jash65571.workers.dev/OneAlbum/guides/) · [Field notes RSS](https://albumdays.jash65571.workers.dev/field-notes.xml) · [Discovery and distribution operations](GROWTH.md)

## Using AlbumDays

- Create an account with a passkey. Save a single-use recovery code under Settings. Anyone holding it can take over your library. Recovery replaces previous passkeys, ends other sessions and consumes that code. Under Passkeys and signed-in devices, review recent security activity and remove unrecognized sessions.
- Customize album covers with a photograph, solid colors or gradients. Group albums into private circles. The timeline groups files by date. Press Ctrl K or Command K for search and shortcuts.
- Share a collection link for uploads. Under View only, choose Originals included for downloads or Previews only for smaller photos and video posters. Choose 1, 7, 30 or 90 days. Viewers can still save anything displayed. Display names identify contributions but do not authenticate guests. Use Manage uploads to pause contributions. Reset guest links to revoke all links for an album. Download any of eight QR styles as PNG or SVG or print on A4 or Letter.
- Upload a queue, pause, and resume from this device. For interrupted uploads reselect the same files within 24 hours. On the cloud site, open File details to save private searchable notes or rebuild a missing preview. Similar groups are suggestions. Review them before moving a selection to Trash.
- Drag, hold and slide, Shift-click or select a day to manage batches. Filter by contributor, filename, favorites or media type. The library uses compact layouts for large groups. ZIP archives use indexed filenames and keep original file contents.
- Restore an album without restoring earlier individual deletions. Trash, unfinished files and queued permanent deletions count toward storage until cleanup succeeds.
- Turn on Review guest uploads in Manage uploads to keep new submissions private until you approve them. Turning the switch off leaves existing holds intact.
- Export an offline copy of your cloud library in Settings. Choose Password-protect this backup to encrypt the file on your device. Keep the password separately. Without it, the protected archive cannot be restored. Anyone with an unprotected archive can read it. Choose backup verifies a new archive without importing. Import library restores it, including private notes and Trash. Make new links after restoring.
- To bring across an earlier library, open the export link above in its original browser profile. Save the private `.albumdays` backup. Sign in to the cloud app, open Settings, select Choose backup and review the import. Keep the source until you verify the originals and Trash. Issue new cloud QR invitations. Old GitHub links retain their original behavior.

## Design and media

The WebGL scene and filmstrip use colors drawn from each image. GSAP drives scrolling and Motion handles transitions. The site uses local Neue Montreal when available and bundled Inter under its OFL license. The sample albums include original generated images and silent MP4 clips. All visible branding is AlbumDays. The historical path and storage identifiers remain compatible.
