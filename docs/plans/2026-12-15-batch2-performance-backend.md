# Batch 2: performance and backend

## Goal

Make the slowest pages load faster and fix the backend gaps found in the 2026-12-15 review: home and the MAM participant page fetch in series, a few lookups have no index while others have duplicate ones, the auth rate limiter does not work across serverless instances, and the app sends no security headers. Error tracking (Sentry) is out: the user is looking into it separately.

## Decisions

- **Home streams by section.** Each of the three sections (lists carousel, daily recommendation, next events) is its own async server component inside its own `<Suspense>`, so they load in parallel and the carousel can show before the rest. Fallbacks are skeletons the same size as the section, so the layout does not jump. Batch 1's Argentina date key stays.
- **MAM participant page** (`/mam/participant/[slug]`): the participant header only needs the participant and user fields. `getMamParticipantBySlug` stops loading every pick with its full movie, unless something on the page uses it (the implementer checks; if a count is needed, use `_count`). The participant read and the search-param parse run in parallel.
- **Indexes to add** (one migration, `perf_indexes`):
  - `Session(userId)`, `Account(userId)`, `Verification(identifier)`: Better Auth looks these up.
  - `MovieList(listId)`: the unique index is `(movieId, listId)`, so loading a list's movies by `listId` cannot use it.
  - `Event(month, day)`.
- **Indexes to drop** (same migration), each already covered by a unique index that starts with the same column:
  - `DailyRecommendation(date)`
  - `MovieGenre(movieId)`, `MovieDirector(movieId)`, `MovieCountry(movieId)`
  - `MamPick(participantId)`
  - `YearTopPick(participantId)`, `YearTopMovieStats(movieId)`
  - `ImdbLtaNomination(userId)`, `ImdbLtaRating(userId)`, `ImdbLtaSkip(userId)`
- **Rate limiting:** `rateLimit: { storage: 'database' }` in `src/lib/auth.ts`, with a new Prisma model `RateLimit` mapped to the table Better Auth expects (`rateLimit` by default; take the exact fields and types from the Better Auth 1.7 docs or `npx @better-auth/cli generate`, do not guess). Default window and max stay. Add stricter `customRules` for `/sign-in/email`, `/sign-up/email`, `/forget-password` and `/reset-password` (assumed: 5 requests per 60 s), the paths Better Auth's own docs single out.
- **Security headers** in `next.config.ts` `headers()` for every route: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. No Content-Security-Policy in this batch (Supabase Realtime, TMDB images and Google sign-in need a careful allowlist; a wrong CSP breaks login). No HSTS: Vercel already sends it on its domains, and a second copy could conflict.
- **Cron secret check** (`src/lib/utils/cron-auth.ts`): compare the `Authorization` header with `crypto.timingSafeEqual` (lengths checked first) instead of `===`.
- **`set-winners.ts`** (`setSingleWinnerAction`) throws on expected failures (no session, not admin, bad input, category or nominee not in the edition). CLAUDE.md says server actions return `{ ok, error }`, because production replaces a thrown message with React #441. Change it to return `{ ok: false, error }` with Spanish messages, and update its caller in `/oscars/admin` to show the error (toast, like other admin actions).
- The IMDB LTA lote deck still loads the whole candidate pool. It is fine at club size; out of scope until a page is measurably slow.

## Rules touched

- CLAUDE.md, Prisma: `pnpm db:generate`, `pnpm db:migrate:create perf_indexes` (does not apply), review the SQL, `pnpm db:migrate:deploy` against the local database only. Production migrates on the Vercel build. Never `db:push`.
- CLAUDE.md, React Compiler: no `useMemo`/`useCallback`/`React.memo`.
- DECISIONS "Session reads that block prerender go through Suspense": home sections keep reads inside Suspense.
- The proxy must keep letting `/.well-known/`, the manifest, icons, `sw.js` and `offline.html` through. Headers must not break the Android TWA's asset links (`X-Frame-Options` does not affect them).

## Changes

1. `prisma/schema.prisma`: add the `RateLimit` model and the five indexes, drop the eleven redundant ones. `pnpm db:generate`, `pnpm db:migrate:create perf_indexes`, review the SQL (only `CREATE INDEX`, `DROP INDEX` and `CREATE TABLE` for the rate-limit table; no data change), `pnpm db:migrate:deploy` locally.
2. `src/lib/auth.ts`: `rateLimit` storage and custom rules.
3. `next.config.ts`: `headers()`.
4. `src/app/(authed)/home/page.tsx`: split into three async section components with Suspense and skeletons. They can live in the page file or under `src/app/(authed)/home/_components/`.
5. `src/lib/api/mam.ts` `getMamParticipantBySlug` and `src/app/(authed)/mam/participant/[slug]/page.tsx`.
6. `src/lib/utils/cron-auth.ts`: constant-time compare (test: right secret passes, wrong secret and wrong-length secret get 401).
7. `src/lib/actions/oscars/set-winners.ts` and its caller: `{ ok, error }` (update `set-winners.test.ts`: each expected failure returns `ok: false` and does not call `revalidatePath`/`updateTag`).

## Tests

- `src/lib/auth` config: a unit test that `rateLimit.storage` is `'database'` and the four custom rules exist, if the auth config is importable in a test without side effects; otherwise skip and say so.
- `next.config.ts`: a unit test that `headers()` returns the four headers for `/:path*`.
- Integration tests must still pass after the migration (`pnpm test:integration` runs `migrate deploy` on embedded Postgres).
- Home: no new test needed; existing tests still pass.

## Docs

- ARCHITECTURE: one line under Stack or a new "Security" note for the headers and the database rate limiter.
- CONVENTIONS: nothing, unless the migration flow surprised anyone.

## Out of scope

- Sentry or any error tracker.
- Content-Security-Policy and HSTS.
- The IMDB LTA candidate-pool query.
