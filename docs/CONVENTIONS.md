# Development conventions

**Verified** unless marked otherwise. Agent-oriented rules also sit in [CLAUDE.md](../CLAUDE.md).

## Tooling

- pnpm `9.15.4` (`packageManager`). Node 22 (`.node-version`).
- `pnpm dev`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:integration`.
- `pnpm knip` reports unused files, exports and dependencies; CI and the pre-push hook run it. Config is `knip.json`: vendored skills and shadcn `ui/` exports are ignored, and `public/sw.js` is an entry because it is registered by URL.
- CI (`.github/workflows/ci.yml`) runs on pull requests and pushes to `master`: frozen lockfile, typecheck, lint, unit tests with coverage (split across two jobs; the required `Unit tests` check passes only if both do), integration tests, `next build`. CI does not migrate production.
- Default branch is `master`, not `main`.

## React and Next

- Functional components. Compiler is on, so skip manual memoization.
- New code that formats a date or time for a member sets the time zone (the servers run in UTC). Oscalos dates use the helpers in `@/lib/oscars/format-dates`.
- A moment members show up for (an event, the ceremony) is shown with the components in `@/components/shared/member-time`: Argentina time on the server, the member's own after hydration. Argentina clock conversions are in `@/lib/utils/argentina-time`.
- A page-level Suspense fallback uses the shared skeletons (`@/components/shared/page-skeletons`), never a full-screen spinner. A page gated by role or phase shows no title text in its fallback.
- A TMDB image uses `AppImage` (`@/components/ui/app-image`) or `unoptimized`, never a bare `next/image`. For a poster, pass `posterSrc()` (`@/lib/poster-src`) as the `src`.
- For the year of a release date, use `releaseYear()` (`@/lib/utils/release-year`), which reads it in UTC, never `getFullYear()`: a release date is stored as UTC midnight.
- A poster card's box uses `poster-box` (`src/app/globals.css`) as the image's direct parent. It draws the placeholder, so don't add a fallback icon. A card with no caption also passes `data-title` to the image, shown if the poster fails.
- A component that renders `motion` from `motion/react` wraps itself in `MotionProvider` (`@/components/shared/motion-provider`), which honours "reduce motion". It is not in the root layout; `motion-provider.guard.test.ts` fails for a file that skips it.
- A heavy form dialog in shared chrome (header, home) loads with `next/dynamic` and `ssr: false`, and its import starts before the click (menu open, pointer enter or focus). The click awaits that import before opening, so a failed download shows the connection toast instead of an error screen.
- Browser code configures Zod through `zod/v4/core` (`src/instrumentation-client.ts`): importing `z` there ships Zod to every page.
- Keep server actions authenticated and Zod-parsed even if the page already redirected.
- Do not pass whole Prisma rows into client components. Pass the fields the client renders.
- Independent fetches in one function should start together (`Promise.all`). The IMDB LTA candidate loader already does this; match it.
- For errors you catch and handle, `console.error` on the server reaches Sentry; on the client, call `Sentry.captureException`. Server actions are the exception to "catch it yourself": `serverAction` logs the error with the action name as the Sentry tag `action`.
- For a `<label>` that wraps bare text and an input, space them with `grid gap-2`, not `space-y-*`: `space-y` skips text nodes, so the input ends up touching its label.
- Client filter and pagination state goes through nuqs, not `useState`, when it should survive a reload.

### Server action errors

- Every `'use server'` export returns `serverAction({ name, fallback }, fn)` from `@/lib/errors`. It returns `{ ok: true, ...fn() }` or `{ ok: false, error }`; `fn` returns an object (wrap a plain value as `{ data }`). `fallback` is Spanish and specific to the action ("Error al guardar el puntaje").
- Authenticate inside `fn` with `requireUser()` / `requireAdmin()` from `@/lib/auth-guards`. The wrapper does not authenticate.
- `throw new AppError('…')` for a failure the user should read. It is shown as is and not sent to Sentry. Any other `Error` is a bug: Sentry gets it, the user sees `fallback`. A `ZodError` shows `Los datos enviados no son válidos`.
- Admin-only actions follow the same rule: an admin sees an `AppError` message, never a raw one. Where the detail helps, build it into the `AppError` (a failed Telegram send is `No se pudo enviar a Telegram: <detail>`, `src/lib/utils/telegram-error.ts`), and never include what was sent.
- `console.warn` does not reach Sentry (only `console.error` is captured). A catch around a Telegram send must not `console.error` a `TelegramSendError` again, because the send already logged it: use `logBackgroundTelegramError` (`src/lib/utils/telegram-error.ts`).
- Never put action input, a password, the VIP code or a score in an `AppError` message or a log line.
- Clients call `runAction(action(...), { success })` from `@/lib/run-action`: it toasts the error, returns `null` on failure and reports a rejected call (network) to Sentry. A call from a page older than the current deploy gets "Hay una versión nueva. Recargá la página." with a reload button instead, because retrying can't work. Check `result.ok` yourself where the failure needs custom UI, and keep optimistic rollbacks on a failed result.
- `src/lib/actions/server-actions.guard.test.ts` fails for a `'use server'` export that does not `return serverAction(...)`. The one allowlisted file is `src/app/(auth)/sign-up/actions.ts` (`verifyVipCode` runs before sign-in and returns a plain boolean); a file on the list that already passes fails the test too.

## Auth

- Every page under `(authed)` checks the session itself. `await requireSession()` comes first, before any data read and before `notFound()`, in every component that reads data, unless a component that already awaited it renders it. Sibling Suspense boundaries each need their own. Never call it inside a `'use cache'` function.
- Role string for feature gates in this app is `admin`, compared on `session.user.role`.
- The profile form checks `ADMIN`, which does not match the pages. If you add a gate, copy the page check (`=== 'admin'`). Do not introduce a third spelling.
- `User.role` is `String?`. The `UserRole` enum in `schema.prisma` is unused by that column.
- VIP: never add a sign-up path that creates a user without `assertVipAllowed`.
- Session cookie cache is 5 minutes (`session.cookieCache` in `src/lib/auth.ts`). A role change can lag until the cache expires.

## Database

1. Edit `prisma/schema.prisma`.
2. `pnpm db:generate`.
3. `pnpm db:migrate:create <snake_name>` — writes SQL, does not apply it.
4. Read the SQL.
5. `pnpm db:migrate:deploy` against your local database (the one in `.env` `DIRECT_URL`).
6. Commit the migration folder with the schema change. Production applies it on its own: the Vercel production build runs `pnpm db:migrate:deploy` before `pnpm build` (`vercel.json`), and a failed migration fails the deploy. Preview builds migrate only the `mmw-v2-dev` database and fail if the Preview env vars point anywhere else (`scripts/db/vercel-migrate.mjs`). Do not also run it against production by hand ([DECISIONS.md](DECISIONS.md) "Production migrations belong on the Vercel production build").

Do not edit a migration after applying it, not even before its first commit: Prisma stores the file's checksum in `_prisma_migrations`, and `pnpm db:migrate:create` then says the migration "was modified after it was applied" and offers to reset the database. **Never accept the reset.** `db:migrate:deploy` and `db:migrate:status` do not report it. To change something already applied, write a new migration.

If the edit already happened and the old text ran anywhere else (merged to `master`, or applied by a preview build), restore the file to what ran and put the change in a new migration. If it ran only on your machine:

1. Commit the final file.
2. Compare the local schema, RLS and grants included (`pg_dump --schema-only`), with what the committed migrations build in an empty database. Fix any difference first, and check by hand any data statement you edited.
3. Ask the user. Then set `checksum` in that local row to the sha256 of the committed file: in Git Bash, the hex part of `git show HEAD:<path> | sha256sum`. Never do this in production.

Line endings are not the cause: Prisma accepts the checksum of a file in LF or CRLF, so a Windows checkout needs no `.gitattributes` rule for this (issue #252).

A migration that creates a table in `public` also adds `ALTER TABLE "<name>" ENABLE ROW LEVEL SECURITY;` to its SQL. Never grant anything to `anon` or `authenticated`, except SELECT on a table Supabase Realtime streams. The app connects as the table owner, so RLS does not affect Prisma. It keeps the table out of the public Data API (see [SUPABASE_REALTIME.md](SUPABASE_REALTIME.md)).

`postinstall` runs `prisma generate`, so install needs `DIRECT_URL` (CI sets a dummy localhost URL).

If `generated/prisma` is half-written and generate fails, delete that directory and run `pnpm db:generate` again.

Local app database is Postgres database `mmw_dev`, often on port **5433** because 5432 may already be another instance. `.env` should point at that local database. `.env.prod` is for deliberate dumps; Next and Prisma do not load it automatically.

`scripts/db/refresh-dev-db.ps1` dumps `public` from the prod `DIRECT_URL` and restores into the local `DIRECT_URL`. It refuses a non-localhost target. `scripts/db/scrub-dev-db.sql` then deletes sessions and OAuth tokens and rewrites accounts into local-only emails (`userN@mmw.test`). Dumps under `.db-dumps/` are gitignored and still contain production data until scrubbed. Do not commit them, quote them, or put the scrubbed password into docs.

`scripts/db/refresh-dev-db.ps1 -Target preview` does the same for the Supabase project `mmw-v2-dev` used by Vercel previews. It reads the target `DIRECT_URL` from `.env.preview` (gitignored, written by hand) and refuses unless it contains the dev project ref and not the production one. It drops `public` there, so run it only on purpose. A restore wipes the Realtime publication and the `anon` grants: afterwards redo the setup in [SUPABASE_REALTIME.md](SUPABASE_REALTIME.md). Open branches share this database; if a preview meets a schema from another branch, refresh it and redeploy.

One-time setup of the preview project (by hand, because it involves secrets):

1. Supabase project `mmw-v2-dev` (free, `sa-east-1`) exists.
2. Create a public storage bucket with the same name as production's and an S3 access key for it.
3. Write `DIRECT_URL` for the dev project into `.env.preview`, then run `scripts/db/refresh-dev-db.ps1 -Target preview`.
4. After the refresh, redo the Realtime setup from [SUPABASE_REALTIME.md](SUPABASE_REALTIME.md) on the dev project: check that `OscarCategory` and `OscarBallot` are published, and run the short grant SQL in section 2 (the restore drops the schema `USAGE` and `SELECT` grants).
5. Create a private Telegram test group with the bot and note its chat id.
6. In Vercel, Preview scope only, set the variables listed under Env. Remove any Preview value that is a copy of production's.
7. Keep Vercel Deployment Protection (Vercel Authentication) on for Preview: scrubbed accounts share the dev password in the committed scrub SQL and keep admin roles, so in-season IMDB LTA scores in the copy would otherwise be reachable.
8. Redeploy a preview and sign in as a scrubbed user.

Do not point `.env` at production for day-to-day `pnpm dev`.

## Tests

- Unit tests mock `@/lib/db`, `@/lib/auth`, and `fetch`. `vitest.setup.ts` loads dummy env from `tests/env.ts` and stubs `next/cache`.
- A component test opts into jsdom with `// @vitest-environment jsdom` on line 1.
- Integration tests call `resetDatabase()` in `beforeEach` and build rows with `tests/integration/factories.ts`. Use them for raw SQL, unique violations, transactions, and aggregates.
- Coverage ignores `src/components/ui/**` and generated Zod.

### Browser tests

`pnpm test:e2e` (`tests/e2e/run.ts`) starts a throwaway Postgres, seeds two databases, builds, starts two servers and runs Playwright on a phone and a desktop size. It needs no `.env`. Install the browser once: `pnpm exec playwright install --only-shell chromium`. Arguments go to `playwright test` (`pnpm test:e2e mam --project phone`); `--reuse-build` skips the build while you write tests, so it does not see changes under `src/`. Server logs, traces and the report end up in `test-results/` and `playwright-report/`.

- Write a browser test for what only a browser with the built app shows: a flow across pages, history and dialogs, sign-in and redirects, what a page sends to the browser. A rule that a function or component holds gets a unit or integration test.
- Import `test` from `tests/e2e/fixtures.ts`: it refuses requests to other hosts, fails on console errors and crashes, checks every TMDB image URL and fixes the browser's date.
- Two servers run from one build with different dates and data: `season` (15 December 2026, IMDB LTA `RATING_OPEN`) and `yearEnd` (30 December 2026, `RATING_CLOSED`). Pick them with `test.use({ server, member })`; the members are in `tests/e2e/data.ts`.
- The app processes run with `TZ=UTC`, as on Vercel, while the browser stays in Argentina time.
- A new signed-in page needs a row in `tests/e2e/pages.ts`, or the smoke test fails.
- The smoke test also runs axe on every page and fails on `serious` and `critical` problems, naming the rule, the element and the reason. Fix the page; do not disable the rule. An accessible name must contain the control's visible text. Before axe it waits for streamed content and entrance fades (`unsettled`); reduced motion would not help, because fades stay on with it.
- `tests/e2e/weight.spec.ts` limits the main pages to 750 KB of compressed JavaScript, and a poster wider than `w342` to twice the device pixels it is shown at. For JavaScript, find what the change brought into the client bundle and load it later or keep it on the server; raise the limit only for growth that is meant, and say so in the PR. For a poster, fix its `sizes`.
- Tests share their server's database and run one at a time. A test that writes must not change what another one reads.
- Seed invented names only, each with the `Zorzalia` marker, so a leak of club data is visible.
- `tests/e2e/preload.mjs` goes into every app process: `.env*` files do not exist for it, only loopback ports of the run accept connections, and the clock is shifted. The run fails if the app tried to reach a host other than TMDB. The one outside request is the build's Google Fonts download (Turbopack, `next/font/google`), which the preload cannot see, so an outage there fails the run.

## Env

Names only. Values stay in `.env` / the host dashboard.

Server (`src/env.ts`): `DATABASE_URL`, `NODE_ENV`, `TMDB_API_KEY`, `RESEND_API_KEY`, `APP_URL`, `VIP_CODE`, storage keys, Telegram keys, the optional `DISCORD_*` keys, the optional `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` (left out of `tests/env.ts` and CI, so tests run as with no key), `CRON_SECRET`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

Client: `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

Optional Sentry vars (`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`) are set on Vercel only. They are left out of `tests/env.ts` and CI on purpose, so tests and CI send nothing.

Add a variable in all three places that must agree: `src/env.ts`, `tests/env.ts`, and the dummy env in CI. A missing Better Auth or Google variable fails the Vercel build even when the auth code is fine.

Preview-scoped Vercel vars (Preview scope only, never copies of production's): `DATABASE_URL`, `DIRECT_URL` (dev project poolers), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_URL`, `TELEGRAM_CHAT_ID`, `TELEGRAM_LTA_CHAT_ID`, `BETTER_AUTH_SECRET`, `CRON_SECRET`. `NEXT_PUBLIC_APP_URL` on previews is overridden from `VERCEL_BRANCH_URL`. A preview build fails if `DATABASE_URL`, `DIRECT_URL`, `STORAGE_ENDPOINT`, `STORAGE_PUBLIC_URL` or `NEXT_PUBLIC_SUPABASE_URL` points at production, and the S3 client refuses production storage at runtime. `.env.preview` (gitignored) holds the dev project's `DIRECT_URL` for the refresh script only.

`DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` and `DISCORD_VOICE_CHANNEL_ID` are optional. On Vercel, Production points at the club's server and Preview-scoped values at a separate test server, preferably with its own bot so the preview token has no access to the club's server. Local `.env` uses the test server.

`DIRECT_URL` is read by Prisma config via `process.env`, not by the t3 env schema. It still has to exist wherever you generate or migrate.

## IMDB LTA operations

- Change phase from the admin controls on `/imdb-lta` (this tree), not by editing env.
- Rotate a batch from that same admin panel. If Telegram send fails, use the announce retry rather than rotating again.
- `pnpm` has no IMDB LTA seed. A JSON extract of production for offline stats was a one-off script in a chat; it is not a package script. Do not invent a new export that prints user emails.

## MAM operations

Follow [MAM_IMPORT.md](MAM_IMPORT.md) for SQL generation. Always `pnpm mam:refresh-scores` after pick or review imports. Special-mention SQL expects participants to exist already. Name mismatches between CSV and `MamParticipant.slug` are handled by the mapping table in `scripts/generate-mam-special-mentions-sql.ts`; extend that table instead of hand-editing production rows when a known alias shows up.

## Copy and language

Member-facing strings are Spanish (voseo: "puntuá", "viste"). Do not translate the UI to English in passing. Docs and code identifiers stay English.

## Files agents should not "clean up"

- `docs/IMDB_LTA.md` and `docs/superpowers/specs/` — historical plans. Update the banner or [HISTORY.md](HISTORY.md) if behavior changes; do not delete them to remove the contradiction.
- `data/mam-movies-cache.json` — shared TMDB cache for the import scripts.
