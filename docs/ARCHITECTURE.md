# Architecture

**Verified** against this working tree unless a paragraph says otherwise.

## Stack

- Next.js 16 App Router, React 19, React Compiler, Cache Components (`next.config.ts`: `reactCompiler`, `cacheComponents`).
- Tailwind 4, Radix UI, React Hook Form, Zod 4.
- Prisma 7 with the `pg` driver adapter. Generated client: `generated/prisma`, imported as `@generated/prisma/client`. App singleton: `src/lib/db.ts` (`DATABASE_URL`). CLI datasource: `DIRECT_URL` in `prisma.config.ts`.
- Better Auth (`src/lib/auth.ts`) with the Prisma adapter, email/password, Google, the admin plugin and passkeys (`@better-auth/passkey`). Handler: `src/app/api/auth/[...all]/route.ts`.
- Supabase is the hosted Postgres in production and the browser Realtime client (`src/lib/supabase-client.ts`, `persistSession: false`). Login is Better Auth, not Supabase Auth.
- TMDB for movie metadata. S3-compatible storage for uploads (`src/lib/utils/s3.ts`). Resend for mail. Telegram for club notifications.
- URL state for filters uses nuqs (`src/lib/searchParams.ts`, hooks under `src/lib/hooks/`).

## Request path

```
proxy.ts (cookie present? public routes?)
  → (authed)/layout.tsx  nav in the static shell; SessionGate in <Suspense>
  → page: requireSession() / server action
```

`src/proxy.ts` is an optimistic gate. It redirects a missing cookie to sign-in. It does not load the user.

`getCurrentSession` (`src/lib/get-session.ts`) is `React.cache` around `auth.api.getSession`. Reads of it sit inside `<Suspense>` so Next can prerender the shell. That pattern replaced an attempt to mark every authed page `instant = false` (see [HISTORY.md](HISTORY.md)).

In `(authed)/layout.tsx` the top bar, the tab bar and the search provider are prerendered and sent before the session is known. Two things wait for it: the account menu (`_components/nav-account.tsx`) and the content area (`_components/session-gate.tsx`: breadcrumbs, film slate, the page and the movie sheet). The pathname is unknown when prerendering some routes, so the nav links read it in their own boundary (`components/shared/with-pathname.tsx`).

A missing session redirects from `SessionGate` (`requireSession()`) to `/api/auth/clear-session`, which drops a stale cookie.

Each signed-in page checks the session itself and does not rely on the layout: `await requireSession()` (`src/lib/require-session.ts`), or `getCurrentSession()` followed by its own redirect, before it reads any data. Sibling Suspense boundaries each do this; components rendered after the check do not need to. `/about` has only static text. `src/app/(authed)/session-check.guard.test.ts` enforces this per page.

Server actions still call `auth.api.getSession` (or an equivalent) themselves. Layout auth is not enough.

## Security

- `next.config.ts` sends `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY` and `Permissions-Policy` on every route. It also sends a `Content-Security-Policy-Report-Only` header built in `src/lib/security/csp.ts` (with `Reporting-Endpoints`); violations are reported to Sentry's security endpoint, derived from `NEXT_PUBLIC_SENTRY_DSN`, and only where that variable is set (Vercel; local and CI send the policy with no report target). Preview deployments also allow the Vercel toolbar origins (`vercel.live`, `wss://*.pusher.com`) so they do not flood the reports. `img-src` also allows `cdn.jsdelivr.net/gh/lipis/flag-icons/flags/4x3/`, where `react-country-flag` loads its SVG flags; only that path, since the rest of jsDelivr serves any GitHub or npm file. Nothing is blocked yet: enforcing the policy is a later change. No HSTS (Vercel sends it).
- Better Auth: production and local use the static `NEXT_PUBLIC_APP_URL`; previews use a dynamic base URL limited to this project's preview hosts and have no Google provider and no passkeys (`src/lib/auth-config.ts`). A passkey belongs to the hostname of `NEXT_PUBLIC_APP_URL`, is added only with a session under 24 hours old, and both adding it and signing in with it need user verification. Previews run on their own Supabase project; `src/lib/db.ts` refuses the production database there.
- RLS is on for every `public` table, and `anon`/`authenticated` are revoked except `SELECT` on `OscarCategory` and `OscarBallot` (migration `supabase_rls_lockdown`). The Supabase Data API exposes nothing else.
- Better Auth rate limiting stores its counters in Postgres (`RateLimit` model, table `rateLimit`) so serverless instances share them. Sign-in, sign-up, `/request-password-reset`, `/reset-password` and `/passkey/verify-authentication` allow 5 requests per 60 s; `/get-session` is excluded. Every other HTTP call to `/api/auth/*` does a small Postgres read and write; server-side `auth.api` calls are not limited.
- Avatar uploads (`src/lib/uploads/avatar.ts`, `updateUser`): the server detects JPEG, PNG or WebP from the first bytes, ignores the file name and `file.type`, caps size at 4 MB, and sets the storage key extension and `ContentType` itself. `experimental.serverActions.bodySizeLimit` is `4.5mb` so those files reach the action (Next's default is 1 MB). New keys are `users/<userId>/<uuid>.<ext>`; the old image is deleted only when it is in the member's own `<userId>/` folder (flat legacy keys and Google URLs are left alone), because `User.image` is a plain string a member could otherwise point at someone else's file. A Better Auth `hooks.before` (`blockClientImage`, `src/lib/auth.ts`) makes `/api/auth/update-user` and `/api/auth/sign-up/email` refuse `image` over HTTP; the profile action's server-side `auth.api.updateUser` call has no `request` and still works.
- The VIP code check (`verifyVipCode` in `src/app/(auth)/sign-up/actions.ts`) is a server action, outside Better Auth's limiter. It allows 5 attempts (right or wrong, junk input included) per 15 minutes per client IP (IPv6 grouped by /64), counted by `consumeRateLimit` (`src/lib/rate-limit.ts`) in its own `appRateLimit` table (`AppRateLimit` model, `vip-code:` key prefix). It is not stored in Better Auth's `rateLimit` table because Better Auth deletes expired rows there without filtering by key, which would erase these counters after about a minute. Each call also deletes rows whose window started over 24 hours ago. The table has RLS on and `anon`/`authenticated` revoked. If the counter cannot be written the check fails closed (`unavailable`).
- The cron secret is compared in constant time (`src/lib/utils/cron-auth.ts`).

## Data access

- Domain reads: `src/lib/api/*`. Several use the Next `'use cache'` directive (MAM, year tops, Oscar edition metadata, events).
- Mutations: `src/lib/actions/<feature>/`. Validate with Zod, then authorize, then write.
- Zod schemas: `src/lib/validations/`. `zod-prisma-types` emits `src/lib/validations/generated/`.
- One movie detail shell serves MAM, year tops, and user lists: `src/components/movie/movie-detail.tsx` with loaders in `src/lib/api/movie-detail.ts`. A sheet can open the same data via the `movieId` search param.
- The poster cards of MAM, `/que-veo`, a list and Top del Año hand their poster to the sheet: `usePosterCard` and `CardPoster` (`movie/poster-card.tsx`) are the card side, the sheet host reads the tapped card's `data-poster-*` attributes (from a link click, or from the button passed to `useOpenMovieSheet`), the card and the sheet poster share one `<ViewTransition>` name and `sizes`, and the sheet's loading state shows that title and poster.
- IMDB LTA and Top del Año fade the new view in after a tap on their tab row: each section's `layout.tsx` is only `SectionTransition` (`components/shared/section-transition.tsx`), which remembers a click on a `TabNav` link and puts `data-tab-switching` on the section when the pathname then changes. The CSS, the last block of `globals.css`, fades the page roots and the children of `data-tab-reveal` (the Top del Año grid, which replaces its skeleton inside the page).
- Global movie search (Ctrl+K / Cmd+K, `src/components/movie/movie-search-palette.tsx`): `src/lib/api/movie-search.ts` runs raw SQL over every `Movie` row (`ILIKE` plus `pg_trgm` word similarity), backed by GIN trigram indexes on `Movie.title` and `Movie.originalTitle`. The `pg_trgm` extension is created by hand at the top of the migration (Prisma ignores extensions without the preview feature). No `'use cache'`. The palette also shows commands and lists: `getPaletteContextAction` (`src/lib/actions/movies/palette-context.ts`) returns lists, MAM participation and the rating-open flag once per page load; `src/lib/palette-commands.ts` builds and filters the commands from `src/lib/nav-items.ts`, which the top nav shares. `searchMoviesAction` also returns the row that leads to ¿Qué veo?, through `readTypedFilters` (parser only, over the cached lists; titles wait 150 ms for it at most). Choosing row B calls `searchQueVeoAction`.

## Feature map

| Area | Routes | Main code | Notes |
| --- | --- | --- | --- |
| Home | `/home` | `src/app/(authed)/home/`, `src/lib/home/now.ts`, `src/components/daily-spotlight.tsx`, `src/lib/api/calculate-daily-recommendation.ts` | The "now" item is chosen before the sections are drawn. One `DailyRecommendation` row per Argentina date, stored as UTC midnight of that date. |
| MAM | `/mam`, `/mam/my-list`, `/mam/participant/[slug]`, `/mam/movie/[movieId]`, `/mam/special-mentions` | `src/lib/api/mam.ts` | Cached league columns on `Movie`. |
| Lists | `/lists`, `/lists/new`, `/lists/[id]`, `/lists/movie/[movieId]` | `src/lib/api/lists.ts` | Creating a list is admin-only. |
| Year tops | `/year-tops`, `/year-tops/mi-top`, `/year-tops/admin`, `/year-tops/[type]`, `/year-tops/movie/[movieId]` | `src/lib/api/year-top.ts`, `src/lib/api/year-top-submission.ts`, `src/lib/actions/year-tops/` | Stats cached on `YearTopMovieStats`, computed on publish. `YearTopSeason` gates which years are public. Reads carry the `year-tops` cache tag. |
| IMDB LTA | `/imdb-lta`, `/lote`, `/rate`, `/ranking`, `/resumen`, `/movie/[movieId]`, `/trivia` (host), `/admin`, `/admin/trivia` | `src/lib/api/imdb-lta.ts`, `imdb-lta-batches.ts`, `imdb-lta-recap.ts`, `imdb-lta-trivia.ts`, `imdb-lta-notifications.ts` | Phase is a singleton row, not an env flag. |
| Seen ("La vi") | marks on movie detail and on MAM, list and Top del Año cards; selection mode ("Seleccionar") on those grids to mark several; progress on `/mam` and `/lists/[id]` | `src/lib/api/movie-seen.ts`, `src/lib/actions/movies/set-movie-seen.ts`, `src/lib/actions/movies/mark-movies-seen.ts`, `src/components/movie/seen-*.tsx` | Private per member; only counts are shown to others. Separate from IMDB LTA. |
| Oscalos | `/oscars`, `/oscars/predictions`, `/oscars/results`, `/oscars/archivo`, `/oscars/archivo/[year]`, `/oscars/admin` | `src/lib/api/oscars.ts`, `src/lib/api/oscars-archive.ts`, `src/lib/actions/oscars/` (`edition-setup.ts` creates, activates and dates editions from pasted JSON; `src/lib/oscars/edition-import.ts` parses it) | Results can stream after the ceremony starts. |
| ¿Qué veo hoy? | `/que-veo` | `src/lib/api/watch-availability.ts`, `src/app/(authed)/que-veo/` | MAM top, published-list and released IMDB LTA movies streamable in the member's country and services. The page passes the member's seen-or-rated ids (`getSeenOrRatedMovieIds`) into the cached section queries; seen movies are hidden unless `mostrarVistas`. Home card in `home/_components/que-veo-home.tsx`; the MAM grid has the same filter (`disponible`). Filters are in `src/lib/movie-filters.ts`, shared with MAM and lists; the ¿Qué veo? URL names are in `src/lib/que-veo-filters.ts`, and the MAM and list ones in `src/lib/catalog-filters.ts`. The text box is `searchQueVeoAction` (`src/lib/actions/que-veo/search.ts`) on ¿Qué veo? and `searchMamAction` (`src/lib/actions/mam/search.ts`) on MAM, over `src/lib/movie-text-search/` (see "Text box"). |
| Perfil de miembro | `/miembro/[slug]`, `/miembros` (directory) | `src/lib/api/member-profile.ts`, `src/lib/api/members.ts` (tag `members`, invalidated by the profile update action and sign-up), `src/lib/users/slug.ts`, `getSeenProgress` (`movie-seen.ts`), `src/lib/api/member-common.ts` (movies in common and picks you have not seen) | `User.slug` (nullable, unique, set once); `/miembro/<id>` redirects to the slug. Cached with tags `member:<id>`, `mam`, `oscars`, `lists`, `imdb-lta-phase`. The Vistas block calls `getSeenProgress(userId)` separately in the page (tag `seen:<id>`), not inside the cached `getMemberProfile`. The "Vos y {name}" section reads each member's public picks cached per member (tags `mam`, `year-tops`) and the viewer's own picks and seen ids outside that cache. |
| Mi podio | `/mi-podio`, shown on `/miembro/[slug]` | `src/lib/api/member-favorites.ts`, `src/lib/actions/favorites/`, `src/components/favorites/` | Table `MemberFavorite`, one row per member and movie (`PODIUM` or `RUNNER_UP`, ranked). Writes lock the member's `user` row and renumber. The profile read is cached (tags `favorites:<id>`, `mam`) and carries no runner-up notes; the editor reads uncached. Drag parts are shared with Top del Año (`src/components/year-tops/pick-row.tsx`, `drop-zone.tsx`). |
| Calendar | `/calendar` | `src/lib/api/events.ts`, `src/lib/api/telegram-events.ts`, `src/lib/discord/`, `src/lib/actions/events/` | Scheduled jobs: `/api/cron/daily-events` and `/api/cron/event-reminders` (cron-job.org). `DISCORD` events can be copied to Discord (see "Discord"). |

There is no separate admin app. Admin UI is a tab or a page inside the feature (`/imdb-lta/admin`, `/oscars/admin`, `/year-tops/admin`, list creation).

## IMDB LTA shape

Phases on `ImdbLtaConfig` (id = 1): `NOMINATION_OPEN` → `NOMINATION_CLOSED` → `RATING_OPEN` → `RATING_CLOSED`. Transitions are manual (`update-phase.ts`).

During rating, movies move through batches of 10 (`ImdbLtaBatch` / `ImdbLtaBatchMovie`): locked (not yet in a closed or open batch), open (current lote), released (batch closed). Ranking and the public Revisar "Por votar" list only use released movies. The open lote is scored on `/imdb-lta/lote`.

Skips are `ImdbLtaSkip`. `pinnedAt` means "Quiero ver". It is set either by pinning an existing skip (`setWantToWatch`) or by the lote deck's Quiero ver button, which creates the skip already pinned (`markWantToWatch`). A score deletes the skip, so the pin goes with it.

Trivia is an admin-operated game (`ImdbLtaTriviaGame`), not a cron. One active game is enforced in the trivia API. An admin can hand the running of one game to a member (`hostUserId`); see BUSINESS_LOGIC "Trivia".

## Realtime

Oscar results subscribe from the browser (tables `OscarCategory` and `OscarBallot`). Postgres changes reach the client only if those tables are in the Supabase Realtime publication and `anon` can `SELECT` them. Steps: [SUPABASE_REALTIME.md](SUPABASE_REALTIME.md). Writes still go through server actions.

The Oscar results page turns the stream on once `ceremonyDate` is in the past.

## Discord

`src/lib/discord/client.ts` calls Discord's REST API v10 with plain `fetch` (no SDK, no gateway connection): create, modify, delete and list guild scheduled events, with a 5 s timeout. Events are `VOICE` type and guild-only. `src/lib/discord/sync-event.ts` compares the event before and after a change and decides between create, modify, delete or nothing; it never throws, failures go to Sentry. The event actions save first, then sync inside the same request and store the outcome on `Event` (`discordSync`, `discordEventId`, `discordSyncFailed`). A row is stored as pending (`discordSyncFailed`) before a create is attempted, so a lost outcome write still offers the retry. A create that may have worked without an answer is looked up (same bot, title, channel and start, and an id no other `Event` row holds) before creating again, and deleted if the event is no longer wanted. Errors carry the HTTP status and Discord's numeric error code, never the response text.

Env vars: `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_VOICE_CHANNEL_ID`, all optional. Unless all three are set the feature is off: no control, no retry button, no link, no calls. The token is server only and never appears in an error or log; client components get only a boolean and the built event URL. The bot needs View Channels, Connect, Create Events and Manage Events.

## Jobs and long requests

`vercel.json` sets the build command (production builds run `pnpm db:migrate:deploy` before `pnpm build`). Vercel runs no crons: all three scheduled jobs are on cron-job.org, which calls production with an `Authorization: Bearer <CRON_SECRET>` header (`src/lib/utils/cron-auth.ts`).

`GET /api/cron/daily-events` runs every day at 22:00 `America/Argentina/Buenos_Aires`, with a second call at 22:20 as the retry. It posts tomorrow's events to Telegram once per event date (claim `events:<YYYY-MM-DD>`) and ensures the daily recommendation for Argentina today and tomorrow. The two parts run independently; either failing makes the response a 500.

`GET /api/cron/event-reminders` runs every 5 minutes. It posts one Telegram reminder for each event that starts within the next hour (claim `event-reminder:<eventId>:<start time ISO>`) and answers with counts only: `found`, `sent`, `alreadySent`, `failed`. A failed send does not stop the others and makes the response a 500; the next call retries it. It has no Sentry cron monitor. It and `daily-events` set `maxDuration = 60`.

`GET /api/cron/watch-providers` is called by cron-job.org too. Each call syncs one batch (`?limit=`, default 150, max 500) into `MovieWatchProviders` (the JSON the detail section reads), and rewrites that movie's `MovieWatchOffer` rows and stamps `Movie.watchProvidersSyncedAt` in one transaction per movie. The same TMDB request (`append_to_response`) and the same transaction also store `Movie.runtime`, `Movie.keywords` and `Movie.overviewEs` (the Spanish plot, `es-MX` first); a 404 leaves those three as they were, and a failed call writes nothing. It also fills genres, directors and countries for a movie with none of that kind, never replacing stored rows; `credits` is asked for only when the movie has no director. Keywords are searched by the ¿Qué veo? theme filter; plots are not shown or searched yet. The Prisma client omits both from movie rows (`omit` in `src/lib/db.ts`). The `WatchProvider` catalogue (name, logo) is upserted once per chunk of 10 movies, in id order, before and outside those transactions: shared provider rows inside parallel per-movie transactions would serialise them and could deadlock. When a batch changed anything the route calls `revalidateTag('watch-providers', 'max')`. A batch of 150 took about 10 s locally, under cron-job.org's 30 s timeout. That figure predates the offers and catalogue writes; re-measure it after deploy. Code: `src/lib/api/watch-providers.ts`.

`/imdb-lta`, `/imdb-lta/admin`, `/imdb-lta/admin/trivia`, `/imdb-lta/trivia`, `/lists/new` and `/oscars/admin` set `maxDuration = 60` because their work (nomination overview, TMDB lookups, Telegram albums and photos) can exceed the default serverless limit. Server actions run under the limit of the page they are posted to; a trivia action killed mid-way cannot revert the state it already claimed in the database.

## Error monitoring

Sentry (org `anton-uc`, project `mmw-v2`, free Developer plan) receives errors from the browser, the Node server (pages, server actions, route handlers), the edge runtime and the daily cron.

- Data collection is set explicitly in `SENTRY_DATA_COLLECTION` (`src/lib/sentry/options.ts`): stack traces, the member id, and the `user-agent` header. No request or response bodies, query strings, cookies, IPs, DB query data or local variables. `referer` is left out because header values are sent whole, and `beforeSendSpan` cuts the query string from `http.target`, which Next.js sets on its server spans and the SDK does not filter. Typed so an SDK update that adds a category fails typecheck.
- Enabled only on Vercel production and preview deployments with `NEXT_PUBLIC_SENTRY_DSN` set (`src/lib/sentry/options.ts`). Local dev, tests and CI send nothing. Traces are sampled at 10% in production and off in preview.
- Init files: `src/instrumentation-client.ts` (browser), `sentry.server.config.ts`, `sentry.edge.config.ts`, loaded by `src/instrumentation.ts`, which also reports request errors. `withSentryConfig` in `next.config.ts` uploads source maps when `SENTRY_AUTH_TOKEN` is set (CI has none, so it skips the upload) and deletes them from the deployed output.
- Browser events go to the same-origin path `/monitoring` (`tunnel` in the browser init) so ad blockers do not drop them. On Vercel, `withSentryConfig` generates a `sentry-tunnel` route at build time and rewrites requests with `content-type: application/x-sentry-envelope` to it; `serveTunnelIntegration` in the server init only supplies the allowed DSN. Keep `/monitoring` out of the `src/proxy.ts` matcher and do not add an app route named `sentry-tunnel`.
- The server captures `console.error` (`captureConsoleIntegration`), so the many catch-and-return-a-message blocks still reach Sentry. The browser does not. `serverAction` (`src/lib/errors.ts`) logs an unexpected action error inside `Sentry.withScope`, so the event carries the tag `action: <name>`; `AppError` and Zod failures send nothing.
- `src/app/global-error.tsx` and `src/app/(authed)/error.tsx` call `Sentry.captureException`. `SentryUser` tags events with the member id only.
- `/api/cron/daily-events` runs inside `Sentry.withMonitor('daily-events')` (`0,20 22 * * *` `America/Argentina/Buenos_Aires`, same as the cron-job.org job), so a missed or failed run opens an issue. Only production sends check-ins (cron-job.org calls only production), so a manual call on a preview does not create a monitor environment that then misses every day.
- No session replays, profiling or Sentry logs.

## Images

- TMDB posters and logos go through `AppImage` (`src/components/ui/app-image.tsx`), which sets a loader (`src/lib/tmdb-image-loader.ts`) that points at TMDB's own fixed sizes (`w92` to `w780`, then `original`). The browser loads them from TMDB's CDN, so they cost no Vercel image transformations. The loader never goes above the size already in `src` (a `w500` src never loads `w780`), and only an `original` src can scale up to `original`. Next's smallest requested width is 300 (`imageSizes`). In dev, Next logs a "loader does not implement width" warning for `fill` images whose `src` already equals the picked size; that is expected and production is unaffected. Use `AppImage` for any new TMDB image. Supabase, Letterboxd and `/brand` images keep the default `next/image` loader. For a movie poster, `posterSrc()` (`src/lib/poster-src.ts`) sets the size, and so the loader's ceiling: it rewrites a stored TMDB URL to `w185`, `w500` (the default) or `w780` (only the daily recommendation on `/home`) and adds the host to a bare path. Never add the TMDB prefix to a poster by hand. The size is a ceiling even on high-density screens, so `w185` is only for thumbnails up to 56 px wide (the blurred movie hero backdrop is the one exception) and anything larger uses `w500`.
- Preview deployments (own database, `mmw-v2-dev`; see DECISIONS "Previews run on their own Supabase project") set `images.unoptimized` (`VERCEL_ENV === 'preview'` in `next.config.ts`), so every image on a preview loads straight from its source with no Vercel resizing. Why: the Hobby plan includes 5,000 transformations a month, and new ones fail with HTTP 402 once it is used up; previews share the production project's transformation allowance, so optimization stays off there.
- `imageSizes` / `deviceSizes` stay as they are: new widths would make the remaining Supabase and Letterboxd images transform again.
- Uploaded avatars go through `AvatarImage` (`src/components/ui/avatar.tsx`), which requests one 300 px version from the optimizer (about one transformation per photo a month), falls back to the original if the optimizer fails, and leaves Google photos alone.

## Mobile app (PWA and Android TWA)

**Verified** for the repo side. The APK build itself happens on a developer machine (see [android/README.md](../android/README.md)).

- `src/app/manifest.ts` serves `/manifest.webmanifest` (name "El VIP de MM", `start_url` `/home`, standalone, teal `#0a181b`). Icons are generated from the brand sources in `assets/brand/`: `pnpm icons:generate` (`scripts/generate-app-icons.ts`) writes `public/icons/*`, `src/app/apple-icon.png`, `src/app/favicon.ico`, `public/brand/logo.png` and `public/brand/mark.png`.
- iOS: `appleWebApp` in `src/app/layout.tsx`. Members use Share → Add to Home Screen. The installed app keeps its own cookies, separate from Safari, so they sign in once inside it.
- `public/sw.js` is registered in production by `src/components/shared/sw-register.tsx`. It only serves `public/offline.html` when a navigation fails, plus that page's icon when the network fails. It caches no app pages, RSC payloads or API responses. Bump its `CACHE` name when `OFFLINE_ASSETS`, or any file in it, changes (`pnpm icons:generate` rewrites the icon).
- Android APK: a Trusted Web Activity built with Bubblewrap from the live manifest. `public/.well-known/assetlinks.json` ties the APK's signing key to the domain; until its fingerprint is filled in, the app shows a URL bar.
- `src/proxy.ts` lets the manifest, icons, `sw.js`, `offline.html` and `/.well-known/` through without a session cookie (`src/proxy.test.ts`).
- Sessions last 90 days and slide forward once a day while used (`session.expiresIn` / `updateAge` in `src/lib/auth.ts`). The exception: an email sign-in with "Mantener la sesión iniciada" unticked lasts at most 1 day (its cookie also ends when the browser closes) and does not slide.
- Below `lg` the authed layout shows a fixed bottom tab bar (`src/components/shared/mobile-tab-bar.tsx`: Inicio, ¿Qué veo?, MAM, IMDB LTA, and Más, which opens the full nav sheet). The content wrapper reserves its height, and bottom-sticky footers and Sonner's `mobileOffset` sit above it.

## Text box

`src/lib/movie-text-search/` is server only: `parser.ts` (with `words.ts` and `themes.ts`) reads the phrase, reads no negation beyond a few simple forms and marks the rest `delicate`, `model.ts` is the single call to Cloudflare Workers AI (`@cf/google/gemma-4-26b-a4b-it`, 8 s timeout, `no-store`, answer checked with Zod; replace it to change provider) and `index.ts` decides whether to call it, merges and cleans with `cleanMovieFilters`. `server.ts` is what both actions share and the only caller of the model: the text checks, the lists (director names, most films first, country codes, the distinct `Movie.keywords` from `src/lib/api/movies.ts`, the last tagged `watch-providers`, and the MAM participants), the daily counter and `participant-names.ts`, which takes member names out of what is sent. Those names (`getMemberNames`, `src/lib/api/member-names.ts`: every account, MAM participant and Top del Año participant) are read uncached, only when the model is about to be asked; if that fails, it is not asked. The keyword list is never sent to the client or the model. `searchMoviesAction` (Ctrl+K) also returns its row through `readTypedFilters`, the parser alone (`readCertainFilters`), which never reaches the model; choosing row B there calls `searchQueVeoAction`.

`searchQueVeoAction` returns ¿Qué veo? URL values, which `que-veo-search.tsx` writes with nuqs. `searchMamAction` answers `params: null` when `hasMamTitleMatch` (`src/lib/api/mam.ts`, not cached) finds the text in a title; otherwise `mam-words.ts` reads the switches and participants, and the action returns MAM URL values, written by `useMamDescriptionSearch` (`src/components/mam/description-search.tsx`). `searchListAction` (`src/lib/actions/lists/search.ts`) does the same for one list: `hasListTitleMatch` shares the grid's title condition, only "que no vi" is kept from `mam-words.ts`, and `useListDescriptionSearch` writes the list URL values. MAM and lists share the title check and reading (`title-box.ts`) and the hook, button and note (`src/components/description-search.tsx`). The links of an empty list are built on the server by `src/lib/lists/search-elsewhere.ts`.

Env vars: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN`, both optional and server only. Without both, the parser answers alone and the privacy line is hidden. A failure logs a fixed message and the HTTP status or error name (`console.warn` for a timeout or a used-up allowance, `console.error` otherwise), never the text, URL, account id or token. The request runs inside `Sentry.suppressTracing`, so no breadcrumb or span records the URL, which holds the account id.

`scripts/que-veo-phrases.ts` reruns the invented phrases (`phrases.fixture.ts`) by hand against the local database, with `--model` to include Cloudflare.

## What this app does not use

- Supabase Auth and Supabase Storage policies for login. Storage uploads go through the AWS SDK.
- Drizzle. It is only an optional Better Auth peer in the lockfile.
