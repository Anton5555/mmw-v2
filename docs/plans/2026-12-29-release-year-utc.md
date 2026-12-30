# Release year in UTC

**Goal.** A movie released on 1 January shows the same year on the server and in every browser. Today the year is read in each machine's time zone, so west of UTC it shows the year before, and React reports a hydration error (#418). The nightly browser tests found it (issue 235).

**Answers and assumptions.** The user approved: one shared function that reads the year in UTC, and test servers always in UTC, as on Vercel. Release dates are stored as UTC midnight of the date.

**Changes**

1. Test first: `src/lib/utils/release-year.test.ts`. The year of `2000-01-01` is 2000 with the process in `America/Argentina/Buenos_Aires`, for a `Date` and for a string; null for no date and for an invalid one.
2. `src/lib/utils/release-year.ts`: `getUTCFullYear()`.
3. Use `releaseYear()` instead of the local calculations in:
   - `src/components/mam-movie-card.tsx`, `src/components/year-top-movie-card.tsx`, `src/components/movie/movie-hero.tsx`, `src/components/year-tops/my-top-editor.tsx`
   - `src/app/(authed)/imdb-lta/_components/nomination-builder.tsx`, `lote/_components/batch-deck-client.tsx`, `rate/_components/rating-page-client.tsx`, `rate/_components/revisar-my-nominations.tsx`
   - `src/lib/api/imdb-lta-batches.ts` (the `getFullYear()` near line 399)
   What each shows for a missing or invalid date stays as it is, except that `NaN` is never shown.
4. `tests/e2e/run.ts`: `TZ: 'UTC'` for every app process (`appEnv`), with a short comment on why. The browser stays in Argentina time.
5. `docs/CONVENTIONS.md`: one line each for `releaseYear()` and for the servers running in UTC.

**Browser test.** `pnpm test:e2e`, with the servers in UTC: it fails before step 3 on the pages of issue 235 and passes after.

**CI time.** One small unit test file; nothing else.

**Out of scope.** The places that already use `getUTCFullYear()`, which are right, and other dates and times on screen.
