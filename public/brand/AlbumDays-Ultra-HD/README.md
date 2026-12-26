# AlbumDays | Final logo kit
Selected concept: **04**. Three curved pieces form an open center, representing shared memories.

## Contents
- `svg/`: Primary horizontal lockup, compact navbar lockup, standalone mark, and wordmark. Each comes in light theme, dark theme, and currentColor versions.
- `png/`: Transparent versions for both themes. Primary logo: 512, 1024, 2048 px wide. Navbar and wordmark: 512, 1024 px wide. Square mark: 128, 256, 512, 1024 px.
- `favicon/`: SVG, multi-size ICO (16, 32, 48 px), PNG (16, 32, 48, 64, 96 px), Apple touch icon (180 px), Android/PWA icons (192, 512 px), and app-icon SVG for each theme. An adaptive SVG follows the browser/OS theme.
- `AlbumDays-preview.png`: Light and dark brand preview.

## Theme colors
| Theme | Logo | Site background reference |
|---|---|---|
| Light | #191918 | #F7F7F5 |
| Dark | #F7F6ED | #111212 |

The logo uses no fixed accent color. Keep photo-driven gradients behind it. Pick the variant that has sufficient contrast against the background. The logo SVGs and logo PNGs have transparent backgrounds; the installed app icons intentionally use opaque backgrounds for reliable display.

## Website use
Copy the SVG and favicon folders into your public assets. Use the compact navbar SVG for the header, the primary logo for larger placements, and the standalone mark for icon-only locations. Wordmarks are vector outlines and do not require a font download.

For full theme integration, render a `currentColor` SVG inline and inherit the site's `--ink` variable:

```css
.brand-logo { color: var(--ink); }
.brand-logo svg { display: block; height: 28px; width: auto; }
```

If using an external image with `<img>`, switch between the two static SVG variants when the site's theme changes. External SVG images do not inherit the parent CSS color.

For an OS/browser-theme-aware favicon:

```html
<link rel="icon" type="image/svg+xml" href="/favicon/favicon-adaptive.svg">
```

To match the website's manual theme toggle instead, use the theme-specific favicon and update its URL when the theme changes:

```html
<link id="albumdays-favicon" rel="icon" type="image/svg+xml" href="/favicon/light-theme/favicon.svg">
```

```js
const dark = document.documentElement.dataset.theme === "dark";
document.getElementById("albumdays-favicon").href =
  `/favicon/${dark ? "dark-theme" : "light-theme"}/favicon.svg`;
```

Adjust the path for a deployment under a subdirectory (e.g. GitHub Pages). The adaptive favicon follows the system color scheme, not a manual website theme override.

## Usage
- Maintain the original aspect ratio.
- Use only the supplied monochrome variants; do not add gradients inside the mark.
- Leave clear space around the logo and ensure it remains readable.
- For very small placements, choose the standalone mark rather than the full lockup.

The selected concept was redrawn as clean, scalable vector artwork. The wordmark uses outlined Inter-based lettering.

## Ultra HD master exports
All the new PNGs are rendered directly from vector shapes, not upscaled from the earlier previews.

| Folder | Dimensions |
|---|---|
| `ultra-hd/{theme}/4K/` | 4096 px wide, including a 4096 × 4096 square mark |
| `ultra-hd/{theme}/8K/` | 8192 px wide, including an 8192 × 8192 square mark |
| `ultra-hd/{theme}/16K/` | Primary lockup, 16384 px wide |
| `ultra-hd/{theme}/UHD-4K/` | Transparent 3840 × 2160 canvas |
| `ultra-hd/{theme}/UHD-8K/` | Transparent 7680 × 4320 canvas |
| `previews/` | 3840 × 2160 light and dark previews on theme backgrounds |
| `AlbumDays-preview.png` | 7680 px wide comparison preview |

All ultra-HD logo exports have transparent backgrounds. For unlimited zoom and sharp print/web reproduction at any size, use the SVG master. PNG is raster artwork and eventually shows pixels at extreme zoom. The smaller website and favicon images are retained intentionally so browsers can load efficient assets.
