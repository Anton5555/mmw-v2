# TMDB images skip Vercel image optimization

## Goal

The Hobby plan includes 5,000 image transformations a month; usage reached 5,501 after the Dec 16–17 features (¿Qué veo hoy? grids, streaming logo rows, the Mis servicios picker, home sections). Almost every transformed image is a TMDB poster or provider logo, and TMDB's CDN already serves fixed sizes. Serve TMDB images straight from TMDB at the closest fixed size, so they cost no transformations, while Supabase, Letterboxd and local `/brand` images keep using Vercel optimization.

## Decisions

- **Per-image loader, not a global `loaderFile`.** With `images.loader: 'custom'` Next no longer uses the default loader. I could not confirm that Vercel still serves `/_next/image` for the non-TMDB images in that case, so the TMDB loader goes on the images that need it and the global default stays.
- **`imageSizes` / `deviceSizes` stay as they are.** Changing them makes every remaining Supabase/Letterboxd image transform again at new widths, which costs transformations this month while the account is over the limit.
- Vercel's own cost guide recommends `unoptimized` (per image or per project) for images that gain little from optimization. A per-image TMDB loader does the same for billing (the browser requests TMDB directly) and also keeps responsive sizes, which matters for `movie-hero.tsx`, which currently asks for TMDB's `original`.
- Preview deployments turn optimization off for every image (user's request).
- A `loader` function prop needs a Client Component, so the wrapper is `'use client'`.

## Rules touched

- CLAUDE.md: React Compiler is on, so no `useMemo`/`useCallback`/`React.memo`.
- No product rule changes. Nothing changes who sees what.

## Changes

1. **`src/lib/tmdb-image-loader.ts`** (pure, no React):
   - `isTmdbImage(src: string): boolean`: true for `https://image.tmdb.org/t/p/<size>/…`.
   - `tmdbImageLoader({ src, width }): string`: replaces the size segment with the smallest TMDB poster size ≥ `width` among `w92, w154, w185, w342, w500, w780`; above 780 it uses `original`. If `src` is not a TMDB `/t/p/<size>/` URL, return it unchanged.
2. **`src/components/ui/app-image.tsx`** (`'use client'`): `AppImage` takes the same props as `next/image` `Image` and renders `Image`, adding `loader={tmdbImageLoader}` when `src` is a string and `isTmdbImage(src)`. Otherwise it passes everything through. The caller's `unoptimized` prop is passed through unchanged.
3. Swap `next/image` for `AppImage` in every component whose `<Image>` can get a TMDB URL and does not already have `unoptimized`:
   - `src/app/(authed)/home/_components/que-veo-home.tsx`
   - `src/app/(authed)/que-veo/_components/que-veo-card.tsx` (poster and provider logos)
   - `src/app/(authed)/imdb-lta/rate/_components/revisar-my-nominations.tsx`
   - `src/app/(authed)/miembro/[slug]/_components/member-sections.tsx`
   - `src/components/daily-spotlight.tsx` (the movie poster; the list image may stay on `Image`, or use `AppImage`, either is fine)
   - `src/components/mam-movie-card.tsx`
   - `src/components/movie/movie-hero.tsx` (both images)
   - `src/components/movie/watch-logo-items.tsx`
   - `src/components/oscars/oscar-ballot-form.tsx`, `oscar-edition-setup.tsx`, `oscar-summary.tsx`
   - `src/components/profile/streaming-providers-field.tsx`
   - `src/components/year-top-movie-card.tsx`
   Images with `unoptimized`, local `/brand/*` images and list images (`list.imgUrl`, Supabase or Letterboxd) stay as they are.
4. **`next.config.ts`**: `images.unoptimized: process.env.VERCEL_ENV === 'preview'`. Preview deployments never use Vercel image optimization (the user does not use previews yet; revisit when previews get their own database). Production and local dev are unchanged. Keep the existing comment style: a one-line comment saying why.
5. Existing tests that mock `next/image` (for example `mam-movie-card.test.tsx`) must still pass; update their mocks if they render through `AppImage`.

## Tests

- `src/lib/tmdb-image-loader.test.ts`: picks `w92` for 24/48/92, `w185` for 160, `w342` for 300, `w500` for 400–500, `w780` for 640–750, `original` for 828+; replaces `/w500/` and `/original/` alike; returns non-TMDB URLs unchanged; `isTmdbImage` is false for Supabase, Letterboxd and relative paths.

## Docs

- ARCHITECTURE.md: one line under images/performance: TMDB images go through `AppImage` with a loader that points at TMDB's own sizes, so they cost no Vercel transformations; use `AppImage` for any new TMDB image.
- ARCHITECTURE.md, same place: preview deployments set `images.unoptimized` (`VERCEL_ENV === 'preview'` in `next.config.ts`), so every image on a preview loads straight from its source with no Vercel resizing. Say why (Hobby plan: 5K transformations a month, and new ones fail with HTTP 402 once it is used up; previews are not used yet) and when to revisit: when previews get their own database and are used for real review, decide whether to turn optimization back on there, knowing previews then share the production project's transformation allowance.
- DECISIONS.md: a short entry "TMDB images bypass Vercel image optimization; previews do not optimize images", with the why and what was rejected (a global `loaderFile`, because it may turn off `/_next/image` for the other hosts; changing `imageSizes`, because new widths cost transformations again).

## Out of scope

- Changing `imageSizes`/`deviceSizes`.
- Moving list covers or avatars off Vercel optimization.
- Anything about the overage already used this month.
