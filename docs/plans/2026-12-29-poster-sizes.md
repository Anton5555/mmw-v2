# Posters at the size the card needs

Issue: #202.

## Goal

Movie grids download TMDB's original poster files (up to 2 MB each; about 7 MB of images on `/mam`). Every poster should download at the size its card needs, and `/mam` should load under 1 MB of images on mobile Lighthouse, with posters still sharp on a high-density phone and on desktop.

## Answers and assumptions

- Stored URLs do not change and there is no migration. Only how they are read changes.
- Fixing the URLs is not enough for the 1 MB target: the top 18 MAM posters add up to 1,263 KB at `w500` and 672 KB at `w342`. The cards say `sizes="50vw … 25vw"`, but their grid (`auto-fill`, 9.5rem minimum) gives cards of about 150 to 235 px at any width. With `sizes` that match, a 1.75x phone picks `w342` (needs 318 px) and a 3x phone still picks `w500`.
- "First visible row": the server does not know the column count (2 on a phone, up to 9 on a wide screen), so the first 9 cards load eagerly. On a phone that is four rows, which the browser already fetched early through its lazy-loading margin.
- On `/que-veo` only the first section shown gets eager posters.
- A movie with an empty `posterUrl` renders no image, because `next/image` rejects an empty `src`. Today those cases request a broken URL. No local row has one.

## Rules touched

- DECISIONS "TMDB images bypass Vercel image optimization": `imageSizes` and `deviceSizes` stay as they are, and TMDB images keep loading from TMDB's CDN.
- ARCHITECTURE "Images": the loader never goes above the size in `src`, so the size given to `posterSrc()` is the ceiling.
- CLAUDE.md: IMDB LTA screens change only how a poster loads, never what is shown.

## Changes

1. `src/lib/poster-src.ts`: `posterSrc()` rewrites any `https://image.tmdb.org/t/p/<size>/…` URL to the requested size. Bare paths get the host and size as today, other hosts pass through, empty stays empty. Same signature (`'w185' | 'w500' | 'w780'`, default `w500`).
2. Hand-made prefixes use `posterSrc()`: `src/components/mam-movie-card.tsx`, `src/components/movie-grid.tsx`, `src/components/movie/movie-hero.tsx` (both images), `src/app/(authed)/que-veo/_components/que-veo-card.tsx`, `src/app/(authed)/home/_components/que-veo-home.tsx`, `src/components/year-top-movie-card.tsx` (inline ternary).
3. `movie-hero.tsx` backdrop: `posterSrc(url, 'w185')`. It is blurred by 40 px at 20% opacity. Render neither image when there is no poster.
4. `POSTER_CARD_SIZES` (`(max-width: 520px) 41vw, 200px`, in `src/lib/poster-src.ts`) on the cards in the 9.5rem grid: `mam-movie-card.tsx`, `que-veo-card.tsx`, `year-top-movie-card.tsx`.
5. `Image … unoptimized` becomes `AppImage` without `unoptimized`. All of these are `Movie.posterUrl` or TMDB search results. Thumbnails up to 56 px ask for `w185`, larger ones keep `w500`:
   - `imdb-lta/ranking/page.tsx` (w185), `imdb-lta/lote/_components/batch-deck-client.tsx` (w500), `imdb-lta/rate/_components/rating-page-client.tsx` (w500)
   - `imdb-lta/_components/`: `bonus-nomination-panel.tsx`, `imdb-lta-admin-bonus-panel.tsx`, `imdb-lta-admin-nominations-overview.tsx`, `imdb-lta-admin-ratings.tsx` (all w185), `nomination-builder.tsx` (search rows w185, the picked grid w500)
   - `lists/new/_components/create-list-form.tsx` (example w185; preview grid w500 with a `sizes`)
   - `src/components/movie-search.tsx`, `src/components/movie/movie-search-palette.tsx`, `src/components/year-tops/my-top-editor.tsx` (all w185)
   - `src/components/ui/focus-cards.tsx`: drop `unoptimized`; skip the image when `src` is empty
   - `miembro/[slug]/_components/member-sections.tsx` and `home/_components/imdb-lta-home.tsx`: their cards are wider than 56 px, so they drop the `w185` they passed and keep `w500`
6. Same problem, not named in the issue, one line each: the draft poster `<img>` in `imdb-lta-trivia-panel.tsx`, and the Oscalos ballot and summary posters (`oscar-ballot-form.tsx`, `oscar-summary.tsx`), which have no `sizes` and so download `original` on a desktop. All use `posterSrc()`. The daily recommendation on `/home` is capped at `w780` (added after the review).
7. Eager first row: `MamMovieCard` and `QueVeoCard` take an optional `eager` prop that sets `loading="eager"`. `mam-movie-grid.tsx` passes it for the first 9 movies, `que-veo/page.tsx` for the first 9 of the first section with movies.

## Tests

- New `src/lib/poster-src.test.ts`: bare path, `original` URL, `w185` URL, other host, empty string, and the default size.
- `src/components/mam-movie-card.test.tsx`: a full stored URL gives a single-prefix `w500` src; `eager` sets `loading`.
- Existing component tests keep passing.

## Browser test

Local production build, database on localhost:5433, seeded test account.

- Before and after: mobile Lighthouse on `/mam` for image weight, plus `/que-veo` and `/home`.
- No request matching `/t/p/w500https:` or `/t/p/w500//` on `/home`, `/mam`, `/que-veo`, a list, Top del Año, a movie page and `/imdb-lta/ranking`.
- Posters look sharp at a 3x phone width and on desktop: requested pixels against card pixels, plus a look.
- Nearby: movie sheet and hero, search palette, infinite scroll on a list. Nothing is submitted.

## Docs

- `docs/ARCHITECTURE.md`, Images: `posterSrc()` sets the size, and the prefix is never added by hand.
- `docs/CONVENTIONS.md`: the `AppImage` line says to pass `posterSrc()` for posters.

## CI time

One in-memory test file and two cases in an existing file: no measurable change.

## Out of scope

- `toTelegramPosterUrl` and anything sent to Telegram.
- Stored data, migrations, `imageSizes` and `deviceSizes`.
- List cover images (Supabase and Letterboxd).
