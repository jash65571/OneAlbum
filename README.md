# AlbumDays

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-dark-theme.svg">
  <img width="300" src="public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-light-theme.svg" alt="AlbumDays">
</picture>

[Open AlbumDays](https://jash65571.github.io/OneAlbum/)

AlbumDays is a browser-based photo and video library for shared occasions. This release runs entirely in the browser. The public repository contains the application and original generated example photography. User files stay on the device.

## Brand assets

The [original logo kit](public/brand/AlbumDays-Ultra-HD/) is the single source for all 82 images. The [brand kit page](https://jash65571.github.io/OneAlbum/brand-kit/) offers individual files and a ZIP built from that same directory. Keep the original files intact. Use SVG for the interface and printed signs, the supplied PNG and ICO sizes for app and browser icons, and the 4K theme previews for social cards. The 8K and 16K artwork is available on demand.

Keep the existing `/OneAlbum/` GitHub Pages path, `onealbum-v1` IndexedDB name and storage keys when updating the branding. Existing invitations, bookmarks and browser libraries depend on them.

## Local development

Use Node.js 24 or later. Run `npm ci` and `npm run dev`, then open `http://localhost:3000/OneAlbum/`. Use `npm run build` to create the static export in `out/`. To preview that export, run `node tests/serve.cjs` and open `http://127.0.0.1:4218/OneAlbum/`.

Run `npm test` for Vitest. Run `npm run e2e` after building for the Playwright suite. The default local browser is Microsoft Edge. Set CI=true and run `npx playwright install chromium` to use Playwright Chromium instead.

## Publishing

The Pages workflow builds and publishes `out/` from main. Use GitHub Actions as the Pages source. The base path is case-sensitive. A domain change requires updating `next.config.mjs` and `components/data.ts`. The postbuild step supplies dotted Next.js payload names for Windows exports.

## How the frontend works

- The App Router exports the home, features, use cases, pricing, help, privacy, terms, library, guest and fallback pages. Query parameters select library views and albums. Guest links include a compact cover palette and a built-in print number. The title and optional host signature travel in the URL fragment. Private photos stay in the browser. A host name is an invitation label and conveys no permissions.
- The homepage invitation demo opens the same guest and library routes used elsewhere. Midnight in Lisbon includes 18 original generated images and two silent MP4 animations. Only posters load in the grid. Slideshow mode plays videos muted and advances when they finish.
- Albums with 180 files or more default to a compact grid unless you chose a density. Large groups render nearby batches of 36 files and reserve the exact height of the other rows. Selection, search, and export work on file IDs from the full filtered list. This reduces rendering work while the browser still loads the local index.
- The WebGL scene and filmstrip use a color pair for each original photograph. GSAP drives the scrolling scenes. Motion handles album transitions. The interface uses locally installed Neue Montreal when available and the bundled Inter variable font under its included OFL license. No commercial font files are in this repository.
- Zustand tracks the current session. IndexedDB stores original files separately from metadata and previews. Local storage holds theme and display name. Browser storage is origin-scoped and shared across paths on the same host. Use a dedicated origin before handling sensitive media.
- Add photos or browser-decodable video up to a combined 1 GB per album, subject to storage and memory limits. Duplicate checks compare file bytes. ZIP exports include the current filtered selection with numeric filename prefixes and unchanged contents. Large exports require memory for the resulting ZIP.
- On the host browser, a guest upload saves directly into the album. Elsewhere the guest prepares a ZIP or uses device sharing, then sends files to the host. The host adds received files after unzipping if needed. Example gallery links show the bundled photos only.
- In a personal album, Manage uploads lets the owner select one or several contributors’ photos and videos, download them or move them to Trash. New uploads distinguish the guest link from the library, even if two people use the same name. Older uploads have no recorded source. Display names are unverified. Anyone using the library in this browser profile has owner controls.
- Guest uploads can be paused per album in the owner’s browser. The setting is checked again in the file write transaction, including for invitations already open in other tabs. Pausing does not affect manual sharing from other devices.
- New covers start with an unused color. The rainbow plus button opens a live editor for a solid color or a two-color gradient. Select either gradient endpoint to edit it. Drag in the color field, adjust the hue slider or type a three- or six-digit hex value. The checkmark accepts the preview, Escape restores the previous color, and saving the album or circle stores it in the library. Presets retain their original numeric IDs. Custom colors use hex strings and gradients use a pair of hex strings.
- Share creates a printable invitation with eight QR shapes. The selected silhouette is remembered per album in local storage. Click the invitation to enlarge it or save the code as a 1440 px PNG or an SVG. The outer artwork leaves the scannable QR and its white margin intact. The browser tests use jsQR to check the exported guest links.
- Select by dragging, holding a photo and sliding, Shift-clicking a range, Ctrl/Command-clicking individual files or selecting a day. Ctrl/Command A selects the current results. Filter by uploader name and media type. Hidden files leave the selection. Guest galleries only allow viewing and downloads.
- Trash uses optional deletion timestamps on existing file and album records. Files still count toward the 1 GB album limit. Restoring an album preserves earlier individual deletions. Permanently deleting a trashed album also removes its previously trashed files. Clearing site data removes all local records.
- Quick Search shows cover art for each album. Search by name, location, date or occasion. Move through matches with the up and down arrows and press Enter to open the selection.
- Circles group albums on this device. The timeline groups files by date added. Samples stay separate from My albums. Press Ctrl K or Command K to search. Use arrows to browse a viewer, Escape to close, and Settings to replay the tour.

## Backend boundary

There is no authentication, server storage, automatic cross-device collection, billing or guaranteed retention. A QR code is a navigation aid, never an authorization grant. Retain backups. Before offering private network sharing, replace the local persistence boundary in `components/store.ts`, add server-enforced upload and view permissions, and implement original storage, expiring invites, rate limits and recovery. The initial architecture target is a Worker API, D1 for metadata, B2 originals and R2 previews. No service credentials belong in the static frontend.
