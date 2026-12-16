# Batch 1 bug fixes

## Goal

Fix four bugs found in the 2026-12-15 review: home loses its daily recommendation every evening, the MAM country filter offers countries with no MAM movies, the app has no Spanish error or 404 pages, and setting an Oscar winner leaves `/oscars/predictions` stale.

## Decisions

- **Daily recommendation is keyed by the Argentina calendar date** (`America/Argentina/Buenos_Aires`), stored as UTC midnight of that date in `DailyRecommendation.date` (same column format as today, so no migration). Existing rows keep working: their UTC date was the same calendar day.
- **The cron makes sure two rows exist: Argentina today and Argentina tomorrow.** It creates a row only when none exists for that date and never overwrites one. Today it upserts, so a re-run could change a recommendation members already saw. The cron schedule (`50 2 * * *`, 23:50 in Argentina) does not change, because the Telegram "tomorrow's events" message depends on it. Ensuring both dates makes a late or skipped cron run harmless.
- **The day's seed and content type come from the Argentina date** (`getDateSeed` on the Argentina date key).
- **Read fallback:** if no row exists for today's Argentina date, home shows the most recent row with an earlier date instead of the empty card. The empty card stays only when the table has no rows at all.
- `getDailyRecommendation(dateKey: string)` takes the date as an argument (a `YYYY-MM-DD` string), so the cache key changes every day. The page computes the key outside the cached function. Tag `daily-recommendation`. The cron route invalidates that tag after creating rows, so a fallback result cached under today's key is replaced.
- **MAM countries** count only movies with `mamTotalPicks > 0`, and countries with zero such movies are left out. `mamTotalPicks` includes special-mention rows (BUSINESS_LOGIC, MAM), so `/mam/special-mentions` keeps every country it needs.
- **Error pages** (assumed copy, Spanish, Film stock tokens):
  - `src/app/(authed)/error.tsx`: "Algo salió mal", "No pudimos cargar esta página. Probá de nuevo en un rato.", buttons **Reintentar** (`reset()`) and **Volver al inicio** (`/home`). Logs the error with `console.error`. Sits inside the authed layout so the top nav stays.
  - `src/app/not-found.tsx`: "No encontramos esta página", "Puede que el link esté mal o que la página ya no exista.", link **Volver al inicio**. Also used by every `notFound()` call.
  - `src/app/global-error.tsx`: same copy as `error.tsx`, with its own `<html lang="es">` and `<body>`, minimal inline-safe styling (the root layout is not rendered).
- **Oscars cache:** tag `getActiveEdition` and `getOscarCategories` with `oscars`, and call `updateTag('oscars')` in `set-winners.ts` next to the existing `revalidatePath` calls.
- MAM and year-top cached reads are only changed by import scripts, which cannot call `updateTag`. They stay as they are; out of scope.

## Rules touched

- BUSINESS_LOGIC "Home spotlight": rotation by `seed % 3` of the date, stored so the same date does not reshuffle. The date becomes the Argentina date; the "does not reshuffle" rule gets stronger (create-only).
- BUSINESS_LOGIC "MAM": main grid only shows movies with `mamTotalPicks > 0`; the filter should match.
- CLAUDE.md: server actions return `{ ok, error }`; production hides thrown messages (React #441), which is why `error.tsx` copy is generic and must not print `error.message`.
- Cron auth (`validateCronAuth`) stays as it is.

## Changes

1. `src/lib/utils/daily-recommendation.ts`: add `getArgentinaDateKey(date: Date, offsetDays = 0): string` (`YYYY-MM-DD` in `America/Argentina/Buenos_Aires`, via `Intl.DateTimeFormat`, no new dependency) and `dateKeyToUTCDate(key)`. Seed from the key.
2. `src/lib/api/calculate-daily-recommendation.ts`: take a date key; if a row exists for that date, return it as success with `created: false` and change nothing; otherwise compute and `create` it (catch the unique violation from a concurrent run as "already exists").
3. `src/app/api/cron/daily-events/route.ts`: ensure rows for Argentina today and tomorrow; report both in the JSON result; invalidate the `daily-recommendation` tag after a create (route handlers cannot use `updateTag`; use `revalidateTag` as the installed Next docs say for route handlers, with immediate expiry). Events part unchanged.
4. `src/lib/api/daily-recommendation.ts`: `getDailyRecommendation(dateKey)` with `cacheTag('daily-recommendation')` and `cacheLife('hours')`; fallback to the latest row with `date <` the key.
5. `src/app/(authed)/home/page.tsx`: compute `getArgentinaDateKey(new Date())` and pass it. (Fetching in parallel is batch 2; leave it.)
6. `src/lib/api/mam.ts` `getMamCountriesWithMovieCounts`: `where: { movies: { some: { movie: { mamTotalPicks: { gt: 0 } } } } }` and `_count.movies` filtered the same way; fix the doc comment.
7. `src/app/(authed)/error.tsx`, `src/app/not-found.tsx`, `src/app/global-error.tsx`.
8. `src/lib/api/oscars.ts` tags; `src/lib/actions/oscars/set-winners.ts` `updateTag('oscars')`.

## Tests

Tests first for the rules:

- `getArgentinaDateKey`: 2026-12-16T01:00Z → `2026-12-15`; 2026-12-16T03:30Z → `2026-12-16`; offset +1 crosses a month and a year end.
- `calculateAndSaveDailyRecommendation` "does not overwrite an existing day": an existing row means no create and no update (update the existing upsert-based tests in `daily-recommendation.test.ts`).
- Cron route test (`route.test.ts`): ensures today and tomorrow, both in Argentina time.
- `getDailyRecommendation` falls back to the latest earlier row when today's row is missing, and returns null on an empty table.
- `set-winners.test.ts`: `updateTag('oscars')` is called on success and not on failure.
- MAM countries: integration test if a MAM integration test file already exists; otherwise a unit test on the `where` shape is enough.

## Docs

- BUSINESS_LOGIC "Home spotlight": Argentina date, create-only, cron ensures today and tomorrow, read fallback.
- ARCHITECTURE "Home" row: one `DailyRecommendation` row per Argentina date.
- BUSINESS_LOGIC "MAM": one line that the country filter only counts MAM movies.

## Out of scope

- Moving the cron, or changing the Telegram events message.
- Cache tags for MAM and year tops (only scripts change them).
- Home page parallel fetches, indexes, rate limit, headers (batch 2).
