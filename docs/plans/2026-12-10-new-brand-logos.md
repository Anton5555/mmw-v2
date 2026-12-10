# New brand logos

## Goal

Replace the app's branding with the two new logos: the square "MM" film-strip mark becomes the app icon (PWA, Apple touch icon, favicon, Android TWA icon URL) and the wide "EL VIP DE MM" film strip becomes the logo in the top nav (desktop and mobile) and on the sign-in and legal pages. The red `MMW` text block goes away.

## Decisions

- The square source has rounded corners and transparent space around them. We flatten it onto its own black to get a full-bleed square, and let iOS and Android round the corners themselves.
- Maskable icon: the whole mark is shrunk to fit inside the central 80% safe-zone circle, on a full black canvas.
- Header: the wide logo shows on every width, including mobile. Only on very narrow screens (< 360px) does the header swap to the square mark. The mobile menu (sheet) title shows the wide logo too.
- The logo sits directly on the dark header (`#0a181b`); no coloured block behind it.
- Sign-in and legal pages keep using `/logo.png`, which now holds the new wide logo (with corrected `width`/`height`).
- The Android TWA's launcher icon only changes after the AAB is rebuilt. Out of scope; noted in the PR.

## Rules touched

None in BUSINESS_LOGIC or DECISIONS. CLAUDE.md: React Compiler is on (no `useMemo`/`useCallback`/`React.memo`).

## Changes

1. **Brand sources.** Copy the originals into the repo at `assets/brand/icon-source.png` (540×540, from `icono.png`) and `assets/brand/logo-wide.png` (1166×352, from `logo.png`). The script reads from here.
2. **Wide logo.** Replace `public/logo.png` with `assets/brand/logo-wide.png`, trimmed of any fully transparent margin (sharp `.trim()`), and also add the square mark at `public/brand/mark.png` (flattened, 128px) for the narrow header. These can be produced by the script (step 3) so they are reproducible.
3. **`scripts/generate-app-icons.ts`.** Rewrite it to build from `assets/brand/icon-source.png` with sharp instead of the polygon monogram:
   - Sample the source's black (a pixel well inside the mark, away from the letters and holes) and use it as the fill colour, so the rounded corners vanish into a full-bleed square.
   - `public/icons/icon-192.png`, `public/icons/icon-512.png`: the mark at full size, flattened on that black.
   - `public/icons/maskable-512.png`: the mark scaled to about 70% of the canvas, centred on black.
   - `src/app/apple-icon.png`: 180px, full size, flattened, no transparency.
   - `src/app/favicon.ico`: an ICO with 16, 32 and 48 px PNG entries. Sharp cannot write ICO, so write the small ICO header and directory by hand around the PNG buffers.
   - `public/logo.png` (trimmed wide logo) and `public/brand/mark.png` from step 2.
   - Keep `pnpm icons:generate` as the entry point. Run it and commit the outputs.
4. **`src/components/shared/top-nav.tsx`.** Replace the red `MMW` link with a `next/image` of `/logo.png` (about 40px tall, width from its aspect ratio, `priority`, `alt="El VIP de MM"`), keeping `aria-label` "El VIP de MM, ir al inicio" and the focus outline. Below 360px, show `/brand/mark.png` (40px square) instead. Replace the red sheet title with the wide logo on the dark background; keep `SheetTitle` for accessibility (sr-only text "El VIP de MM" or the image `alt`).
5. **`src/app/(auth)/layout.tsx`, `src/app/(legal)/layout.tsx`.** Update `width`/`height` to the new logo's real size, and fix the auth layout's `alt` from "Míralos Morir" to "El VIP de MM".
6. `public/offline.html` already points to `/icons/icon-192.png`; nothing to change.

## Tests

No product rule is touched, so no new unit tests. `checks` runs typecheck, lint and the existing unit tests. Verify visually in the browser preview: the header at 1280px, 390px and 340px wide, the mobile menu, `/sign-in`, `/privacy`, and that `/icons/*.png`, `/apple-icon.png` and `/favicon.ico` serve the new mark.

## Docs

None, unless ARCHITECTURE or README mentions the monogram/polygon icon script; update that line if so.

## Out of scope

- Rebuilding the Android AAB/APK.
- Changing the app's colours or any other screen.
