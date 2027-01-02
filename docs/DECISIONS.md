# Decisions

Each item is a choice that should not be relitigated by accident. This file holds decisions that are built; ones decided but not built yet are open GitHub issues labelled `decision` (see [INDEX.md](INDEX.md)). An entry that came from such an issue cites its number. **Verified** means this tree still implements it. Sources are chat titles plus ids; they are pointers, not transcripts.

## Product

### IMDB LTA votes stay on the site

**Verified.** Telegram announces batches and a few social events. Scores are submitted in the app. A pure in-Telegram poll was sketched and dropped.

Source: [IMDB LTA voting alternatives](d41a319b-0236-462b-a754-53f17b591b12).

### Batches are opened by an admin, not a clock

**Verified.** Early design used a cron every couple of days. The user stopped that: new batches start from the UI. `vercel.json` has no IMDB LTA cron.

Source: same chat.

### Hide group scores until the rating phase closes

**Verified.** Ranking route and tab exist only in `RATING_CLOSED`. Revisar strips aggregates while rating is open. This reverses the original plan in `docs/IMDB_LTA.md`, which described a live ranking during `RATING_OPEN`.

The admin page is the exception, on purpose: organizers need to see who scored what without publishing a promedio to the club.

Sources: [Sin promedio display logic](d48c58b4-3c72-476c-ad09-4c3165ca4899), [Admin only votes page](f55ab44e-2f45-48ca-99f1-8b2dc4ba3147).

### Anyone may rate any released candidate

**Verified.** `canUserRateMovie` no longer blocks the sole nominator. Tests that still say "solo pick" expect `allowed: true`.

Source: [Voting rule code check](f8adcc89-7b0c-42b7-a7d2-17c4ac785419).

### Revisar is four exclusive piles

**Verified.** Por votar, Ya puntuadas, No vistas, Quiero ver. A skip is not "still needs a vote", and a pin is not a plain skip. Open-batch skips must show up; hiding them was a bug.

Quiero ver is a pin on a skip (`pinnedAt`), not a second wishlist table. Scoring removes the skip and the pin.

Sources: [IMDB revisar page navigation](22b92e35-ae8d-45d4-891b-95137a479e45), [No vista item visibility](db2c48cb-9e8d-47ad-aa8d-f0bf351da7a1), [Favourite mark for movies](32e56825-4fb6-4ccb-9d6a-6f68f7b76052).

### Estadísticas shows only personal stats

**Verified (20 Nov 2026).** Personal stats live on their own tab, Estadísticas (`/imdb-lta/stats`). They were first placed on top of Revisar, renamed Inicio, but that pushed the score lists down. Revisar keeps its name and its job (reviewing scores), and "Inicio" is already the site home in breadcrumbs. Scope is movies from open and closed lotes. It shows your own scores in aggregate and released-movie counts by década, género and país.

Rejected, because they bias voting during the season:
- Club participation figures, even anonymous ones.
- Per-member progress tables.
- "You vs the club" comparisons.
- Your own top-scored movies list.

`/imdb-lta` still shows the Lote during `RATING_OPEN`.

### `/imdb-lta` renders the current phase instead of redirecting

**Approved (30 Dec 2026).** Tapping the IMDB LTA tab took two or three trips to the server, one after another, because `/imdb-lta` answered with a redirect during `RATING_OPEN` and `RATING_CLOSED`. It now renders that phase's page, so the address stays `/imdb-lta`. The phase is read on every request.

Next keeps `/imdb-lta` and `/imdb-lta/lote` mounted at the same time, each with its own voting deck. The votes of the browser session live in one shared store (`lote/_components/batch-votes.ts`), so a movie voted at one address is not offered again at the other.

Rejected: pointing the nav links at the current phase's page. The nav is prerendered and stays mounted, so it would need a cached phase, and an app left open across a phase change would keep the old link.

### The season recap compares with the club, after RATING_CLOSED only

**Approved (15 Dec 2026).** The season recap (`/imdb-lta/resumen`) may show "you vs the club": the club average next to yours, where you scored furthest from it, an agreement phrase, and club highlights (podium, most watched, most divisive, most wanted in Quiero ver). This does not reverse "Estadísticas shows only personal stats": Estadísticas (`/imdb-lta/stats`) keeps its rule and never shows group data, in any phase. The reason the comparison was rejected there was bias while voting is open; once the phase is `RATING_CLOSED` nothing can change, and the final ranking is already public.

Guards: the loader returns nothing outside `RATING_CLOSED` (the page also redirects), the tab is hidden, and the personal section carries only your own scores plus club averages, never another member's individual score. Server-rendered share images were rejected; Compartir builds the PNG in the browser.

### Nomination writes die on a fixed date; the phase does not

**Verified.** 6 Nov 2026, end of that calendar day in Argentina. Label: Para los rezagados. An admin still has to move `NOMINATION_OPEN` → `NOMINATION_CLOSED` before rating, so the candidate set freezes as a deliberate step.

The 31 Oct 2026 cutoff is **historical**.

Sources: [IMDB LTA phase 1 enable](533e33d5-f8b8-476e-a3a4-74ae300ec5f6), [IMDB LTA stage 1 deadline](c728da63-6ad3-4fcb-ae50-885851c20e8c).

### Nominación extra is an overlay, one-shot, with a soft deadline

**Verified** in this tree (Dec 2026). Mid-season, phase-1 nominators get one extra pick until a fixed end date (31 Dec 2026). It is stored as three timestamps on `ImdbLtaConfig` plus `ImdbLtaNomination.source`. A fifth `ImdbLtaPhase` was rejected because rating and lote rotation must keep running during the window.

- One round per season. Re-opening after close is out of scope.
- The window ends on a fixed date, not 3 days after opening (the earlier rule). The plan was to open it on 24 Dec, so three days would have fallen over Christmas; members get until the end of the year instead.
- The deadline only blocks writes. An admin closes the window by hand, which is also when the close post goes to Telegram. Auto-closing was rejected.
- There is no automatic "halfway" gate. The admin decides when to open it.
- "Nobody has nominated this movie" cannot be a unique constraint, because phase 1 lets many people nominate the same film. A partial unique index on `(userId) WHERE source = 'BONUS'` was rejected too, since Prisma cannot model it and it would show up as drift. One transaction-scoped advisory lock serializes bonus adds instead, which is cheap at club size.

### Trivia is a manual admin game

**Verified.** No cron, and no bot that writes trivia posts from admin statistics. The admin search page is data for a human to use.

Sources: [Telegram movie trivia bot](8f695428-bcb6-4536-9802-d6a03a42f5d5), [IMDB LTA search improvement](2f017c71-650e-43c8-8727-48cad305c186).

### Trivia clues are written by hand

**Verified.** The app used to build a TMDB clue ladder (keywords, year, country, music, cinematography, editing, director) and send it step by step. The user found the clues too obvious: keywords often describe the plot and the director nearly gives the film away. The ladder, the "Siguiente pista" button and the `clues` / `clueStep` columns were removed. Whoever runs the game writes clues in the group.

### Trivia hosts are per game, not a role

**Verified.** A member can run one trivia without becoming admin. The right is a column on the game (`ImdbLtaTriviaGame.hostUserId`) and only counts while that game is `ACTIVE`, so it ends with the game. A role or permission flag on `User` was rejected because someone would have to remember to remove it.

### Oscar ballots are one-shot

**Verified.** Unique `(user, edition)` and no update path. Closing 3 hours before the ceremony is so late votes cannot trail public information. The ceremony is typed in Argentina time and the server's message keeps it, since the club is mostly there; the Los Angeles clock once used in the message was dropped. On screen a member elsewhere reads their own time (see [Times in the member's zone](#times-in-the-members-zone)). Other members' picks are shown only once the edition is closed (`isEditionClosed`), so late voters cannot copy them.

### Times in the member's zone

**Verified** (user's answers). Events and the ceremony are typed in Argentina time, and a member whose clock differs reads their own, because members live in Madrid and London too. The server renders Argentina time and the browser swaps it after hydration, since only the browser knows the zone. An event stays on its Argentina day, and the text names the member's day when it differs. Rejected: showing both times, moving events to the member's day, and typing in one's own zone (from Madrid it could save another day). Events saved from abroad with a mismatched day were not repaired.

### New Oscar editions start inactive

**Verified.** Setup creates an edition with `isActive: false`; only Activar switches it, so last year's results stay up until the admin is ready. Category names stay as written in the source JSON (English, like 2026). Replacing a year with an empty ceremony date keeps the stored date, and the date of an active edition with ballots cannot be cleared, because no date removes the 3-hour cutoff.

### Collaborative lists

**Verified.** An admin starts a list and names a member as owner; members fill it while it is open; the admin closes it; the owner reviews and approves. Why open: the ideas for lists come from members, and pasting IMDb ids made the admin the bottleneck. Why removal is own-only while open: anyone can add without a limit, so a member must not be able to wipe another's picks; admins can still remove anything. After close the owner decides, with the admin as fallback. Why old lists stay ownerless and `PUBLISHED`: the owner was never recorded, guessing it from the free-text `createdBy` would be wrong, and the migration stays purely additive. Published is final: reopening is only possible from `CLOSED`. Open and closed lists are visible in Listas with a badge, but kept off the home lists row, the daily spotlight and movie pages until approved. The old batch path stays as "Lista completa".

**Telegram posts only while open.** The group gets the announcement, each add while the list is OPEN, and the close and approve messages. The owner's edits during review are not posted: they are curation of a finished list, and one message per swap would flood the group right when the admin has closed it. A "Lista completa" is not announced because nobody can add to it.

### Home leads with what is current

**Verified.** `/home` opens with one compact "now" card (lote with votes missing, event of today or tomorrow, open list to fill), and the published lists are a row, newest first (#207). Why: it used to open with a carousel of every published list in random order. That hid what changes daily, made it hard to find a list again, and drew 30 slides when most people see one or two. Older lists still come back through one "Redescubrí una lista" card, the same all day.

Rejected: a big image at the top (events have no artwork, and it pushes the rest of the page below the first phone screen); shipping a smaller first step before the full change; picking the older list at random on each visit.

### Daily recommendation is keyed by the Argentina date and create-only

`DailyRecommendation` has one row per `America/Argentina/Buenos_Aires` date, stored as UTC midnight of that date, and the cron only creates rows (today and tomorrow), never overwrites. Why: the UTC key made home empty from 21:00 ART, and the old upsert let a re-run change a pick members had already seen. If today's row is still missing, home falls back to the latest earlier row.

### Year-top picks stay hidden until an admin publishes

Members save their Top 10, Mejor vista and Peores straight into `YearTopPick` as they edit (so nothing is lost), but a year with a season that is not `PUBLISHED` is filtered out of every community read and the available-years lists. `YearTopMovieStats` is computed only on publish. The alternative, a separate staging table copied on publish, was rejected as a second source of truth for the same rows. Drafts (Borrador) are private notes: not even admins read them.

### Movie picker falls back to TMDB name search

**Verified.** Members had to look up an IMDb id to add a movie we did not have yet. The picker (`MovieSearch`) now also searches TMDB by name, but only when our database finds nothing or when the member clicks "¿No está? Buscar en TMDB". The TMDB search is cached for a few minutes by query, needs 3 characters and returns at most 8 results. Nothing is written until a result is picked; the import is the same as the IMDb-id one. A TMDB result without an IMDb id cannot be added, because `Movie.imdbId` is required. The TMDB search runs in English (`language=en-US`), because members search foreign movies by their English title ("The Godfather") and Spanish-language movies by their original title, which TMDB matches in any language. A Spanish translation of a foreign title ("El padrino") does not match. TMDB rows then show the same English title and original title that the imported movie is saved with. The phase-1 nomination builder stays DB-only. Nominación extra was DB-only too; that was reversed on 24 Dec 2026, because members could not find by name a movie we did not have. Its picker searches TMDB the same way but keeps its own list, so it can show "Ya está en el pool" and open the confirm dialog.

### Mi Top drag and drop is an extra, the buttons stay

Reordering and filling the lists by drag (`@atlaskit/pragmatic-drag-and-drop`) is added on top of the arrow, X and list buttons, which remain the keyboard, screen-reader and touch path. Drag starts only from a grip handle, so swiping a row still scrolls on a phone and buttons never start a drag. Rejected: whole-row drag (breaks scrolling and buttons), and pushing the last pick out of a full list on drop (silently loses a pick; a full list refuses instead). Keyboard drag and drop is out of scope because the buttons cover it.

### Board deleted (Dec 2026)

**Verified.** The post-it board (`/board`, `/api/board`, `BoardPost`, Lexical) was deleted with its table and rows. It was off and unreachable, its actions did not validate input, and `reorderBoardPostsAction` let any member reorder every post. Rejected: fixing it and keeping it behind `BOARD_ENABLED`, since nobody could reach the code. `/board` is now an ordinary 404. The earlier rule is in [HISTORY.md](HISTORY.md).

### Film stock look (Nov 2026)

**Verified in code on `feat/film-stock-redesign`.** The earlier "UI polish stays surgical" decision (keep the zinc and yellow film-club palette, decline a type system and header redesign) was reversed on 19 Nov 2026 because the stock shadcn zinc theme read as generic.

- Palette: teal ink `#0f2226`, surface `#17323a`, border `#2a4c55`, label cream `#f1e9d8`, box yellow `#f2b632` (primary), box red `#d8392b` (logo block, destructive). Dark only.
- Type: Barlow body, Barlow Condensed for `h1`–`h3` (`h1` uppercase).
- Shape: `--radius` is 0.25rem and `rounded-xl/2xl/3xl` are flattened to it.
- The hard-coded `zinc-*`, `yellow-*` and `amber-*` Tailwind classes are not rewritten per file. `globals.css` `@theme` remaps those palettes to the Film stock colours. Prefer the semantic tokens (`bg-card`, `text-muted-foreground`, `text-primary`) in new code.
- Navigation is the Tinta top bar (`top-nav.tsx`: dark bar, red MMW block, yellow underline on the active link, sheet menu below `lg`). The sidebar, `nav-main`, `spotlight-cursor`, `lamp-background`, film grain and the per-card fade-up stagger on poster grids were removed.
- Breadcrumbs are a quiet trail inside the page column, not a second bar under the top nav. Sections with their own tab row (IMDB LTA, a year-top list) skip the trail.
- Section views switch with `TabNav` (underlined, like the top bar), not pills. In IMDB LTA the member tabs come first and the admin tools sit apart on the right behind a shield icon.
- List cards put title, description and requester under the image, so no text depends on hover.
- `white` is remapped to the label cream. Participant initials use muted ink colours.
- Rejected on the way: a cream header bar, bright cobalt blue, light/paper themes, and a neutral graphite or midnight refinement of the old look.
- Not done: renaming the `glass-*` components (they are flat zinc cards now), and the gradient and `backdrop-blur` sweep outside the nav. Poster scrims are intentional.

### Seen marks are private; only counts are public

Members mark movies as seen (`MovieSeen`). Other members see counts on a profile, never which movies. Seen tracking is its own table and never reads or writes IMDB LTA data, and MAM picks do not auto-mark (picks come from imports, and auto-marking would make the first progress number feel invented).

Rejected: fully public marks (a member's taste and gaps become a social scoreboard), fully private with no counts (the profile has nothing to show), and per-movie "N miembros la vieron" (in a small club it leaks who saw what by elimination, and nobody asked for a club-wide figure).

Marking several movies at once only marks. Rejected: unmarking in bulk, since one slip could remove many marks with no undo. Year-top cards had no seen control at first; they got the eye with the selection mode, so that the movie grids behave alike.

### Discord events are a one-way copy of the calendar

**Verified.** A member can have a `DISCORD` event created in the club's Discord server (see BUSINESS_LOGIC "Discord events"). Sync goes from the app to Discord only. A Discord failure never blocks the calendar: the event is saved or deleted and the member gets a warning, and a retry button after a failed create or edit. Deleting is not blocked either, because a bot that lost access would leave events nobody can delete. Every Discord event points at one fixed voice channel, set in configuration.

Rejected: importing events created in Discord (needs polling or an always-on bot) and choosing the channel in the form.

## Engineering

### Better Auth plus a server VIP gate

**Verified.** Email sign-up and Google sign-up both go through `databaseHooks.user.create.before` → `assertVipAllowed`. The client cookie `vip_ok` is an HMAC of an expiry, keyed with `BETTER_AUTH_SECRET`, TTL 10 minutes. Scripts with no request context, and the path `/admin/create-user`, skip the check.

Google sign-in uses `disableImplicitSignUp: true` and `prompt: 'select_account'`. A Google account does not create a user unless the person is on the sign-up form (`requestSignUp`).

A client-only VIP check was rejected after it was obvious the sign-up API could be called directly.

Source: [Google sign-in VIP gate](8e6d3daf-c333-41ba-8706-ca9f20567ae4).

### Prisma, two URLs

**Verified.** `DATABASE_URL` is the runtime pool (Supabase transaction pooler in production). `DIRECT_URL` is what `prisma migrate` uses (session pooler in production; local Postgres in development). Migrations are create-only first so a shared database is not migrated by accident.

`pnpm db:push` is for a throwaway dev database only.

### Production migrations belong on the Vercel production build

**Verified.** `vercel.json` `buildCommand` runs `scripts/db/vercel-migrate.mjs`, then `pnpm build`; in production the script runs `pnpm db:migrate:deploy` (added in #89, 14 Nov 2026). The `&&` makes a failed migration fail the deploy. Previews migrate only the dev database (see "Previews run on their own Supabase project"). GitHub Actions was rejected because it races the deploy. Merging a PR with a migration is enough; do not also run it by hand.

Source: [Database migration CI](ab68d902-3926-4c77-8e9d-ddabbd00b5c8).

### Previews run on their own Supabase project

**Verified.** Vercel previews use a separate free Supabase project, `mmw-v2-dev` (ref `vjkzulimoxwldqdeyhlk`), holding a scrubbed copy of production (`scripts/db/refresh-dev-db.ps1 -Target preview`, the same dump, restore and `scrub-dev-db.sql` as the local refresh). Local development keeps the local Postgres. Rules:

- **Guards.** `scripts/db/vercel-migrate.mjs` (run by `vercel.json` before `pnpm build`) migrates production as before, migrates a preview only when `DATABASE_URL` and `DIRECT_URL` both point at the dev project, fails the preview build if either points at production or at anything else, and does nothing elsewhere. `src/lib/db.ts` throws on a preview whose `DATABASE_URL` is the production project, and the S3 client (`src/lib/utils/s3.ts`) throws when `STORAGE_ENDPOINT` or `STORAGE_PUBLIC_URL` is production's: otherwise a preview would upload to the production bucket and delete real members' avatars (the scrubbed copy keeps user ids and image URLs). The build script also refuses `NEXT_PUBLIC_SUPABASE_URL`, `STORAGE_ENDPOINT` and `STORAGE_PUBLIC_URL` pointing at production. Refs and rules live in `scripts/db/db-projects.mjs`. A preview with Preview env vars still copied from production fails on purpose.
- **Auth.** Each preview has its own URL, so on previews `baseURL` is dynamic, limited to `mmw-v2-*-anton-martinezs-projects.vercel.app` (`src/lib/auth-config.ts`); production and local keep the static URL. `NEXT_PUBLIC_APP_URL` on previews is `https://$VERCEL_BRANCH_URL` (set in `next.config.ts`), so Telegram buttons point at the preview. Google is not offered on previews: the provider is left out on the server and the button and divider are hidden (`NEXT_PUBLIC_VERCEL_ENV`), because Google redirect URIs cannot use wildcards. Passkeys are left out the same way (no plugin, no button, no profile section). Previews have their own `BETTER_AUTH_SECRET` and `CRON_SECRET`.
- **Telegram.** Previews post to a private test group through Preview-scoped `TELEGRAM_CHAT_ID` and `TELEGRAM_LTA_CHAT_ID`.
- **Shared dev database.** Open branches share it. A branch's migration stays applied after the branch is abandoned, so an older preview can meet a newer schema. Fix: refresh the dev database from production (it brings production's `_prisma_migrations`), then redeploy.
- **Free tier.** A free project pauses after about a week idle; preview pages then fail until it is restored from the Supabase dashboard.
- **Deployment Protection stays on.** Scrubbed accounts share the dev password from the committed scrub SQL and keep their admin roles, and in-season IMDB LTA scores are in the copy, so Vercel Authentication must stay on for Preview.

Rejected: Supabase branching (needs a paid plan, about $0.013 an hour per branch, and starts from Supabase's own migrations rather than a production copy); sharing the production database; Better Auth's `oAuthProxy` for Google on previews.

### Tests use embedded Postgres, not Docker

**Verified.** `pnpm test:integration` starts `embedded-postgres` 17, runs `migrate deploy`, and refuses `TEST_DATABASE_URL` unless the host is localhost and the database name contains `test`.

### Session reads that block prerender go through Suspense

**Verified.** Next 16 with Cache Components complained when authed layouts called `connection()` / `getSession` in a way that blocked prerender. The fix is `getCurrentSession` inside `<Suspense>`, not `instant = false` on every page.

The signed-in layout keeps the boundary small: the nav is the same for everyone, so it is prerendered, and every page stays behind `SessionGate` (#206). Rejected: rendering pages ahead of the layout's check because each page checks the session itself. The gate handles the redirect and the shared parts of the content area. It does not replace the page's own check, which every page still needs (CONVENTIONS, Auth). Both share one cached lookup, so checking twice costs nothing.

Source: [Next.js prerendering error](e0ec2f02-930f-4faf-b57d-efdb2a6e3a84).

### One movie detail component

**Verified.** MAM, lists, year tops and IMDB LTA each have a route, and each route loads context into `MovieDetail`. The IMDB LTA route and sheet show the same club data as year tops (MAM picks, tops, lists, Dónde verla), never IMDB LTA scores. A second detail component per feature was the thing that got consolidated.

### The poster transition defers the URL value, and the sheet fades

The sheet renders from `useDeferredValue` of `?movie=`, not from a `startTransition` around the nuqs setter: nuqs can apply the new id from its own synchronous store, outside the transition, and React runs a transition started in `popstate` (the back button) without animation. A sheet opened from a poster card (MAM, ¿Qué veo?, lists, Top del Año) fades instead of sliding, because a sliding panel would move the poster's landing place while the poster is travelling. Every other way in keeps the slide. Forward in history to the movie of the card tapped last on that page flies again; opening without a card (Ctrl+K, a random pick) forgets that card. The provider sits inside the session gate because it reads the URL, and the shell outside the gate is prerendered.

### Tabs fade in only after a tap on a tab

IMDB LTA and Top del Año fade a tab's view in: 150 ms, opacity only (so reduced motion keeps it), on the skeleton and on the content that replaces it. A fade, not a slide: tabs are the same place with other content. The old view does not fade out. Voting, filters, pagination, a refresh, the first load and back or forward do not fade, so any other click, a key press or a history step turns it off. The mark that the CSS fades on is set when the new pathname arrives, not at the tap, or the old page would replay the fade. The listener is on the document because the top bar, the tab bar and the movie sheet are outside the section.

Rejected: a view transition (`<ViewTransition>`). It crossfades both views, but what it captures cannot be tapped, so taps on the tabs and the bars were lost for the length of each fade. Also rejected: forwarding those lost taps by hand (fragile) and holding the old page until the data arrives (a tap feels ignored on a slow connection). The Oscalos archive also uses `TabNav` and was left as it is.

### A poster's placeholder is a static CSS background

`poster-box` puts a film icon behind the image, and the image paints over it. There is nothing to remove when the poster arrives, even from the cache or before hydration. It does not delay the largest paint. A missing or failed poster ends in the same box. List cards have no caption, so there a failed poster also shows the title. On the cards that fly, the icon goes off when a card's poster leaves for the movie sheet, and stays off on that card until another movie is tapped. Rejected: state set by `onLoad` (it misses images that finished before hydration) and a shimmer (it needs script to stop when a poster fails).

### Filter state lives in the URL

**Verified.** nuqs parsers in `src/lib/searchParams.ts`. Page changes are transitions so the grid does not freeze on every click.

### Phone app is the website (PWA + Android TWA), not a native app

**Verified.** Pages are server components and mutations are server actions, so a native app would need a new API and a second UI. The installed app loads the live site instead: a PWA on iOS and Android, plus an APK built as a Trusted Web Activity for members who want one. A Capacitor/WebView wrapper was skipped because Google blocks OAuth sign-in inside WebViews, and Google login is in use. Apple has no TWA and no free sideloading, so iPhone users get the PWA only.

### 90-day sliding sessions

**Verified.** Better Auth's default (7 days) signed out anyone who didn't open the app for a week, which feels wrong in an installed app. Sessions now last 90 days and are extended at most once a day. Trade-off: a stolen cookie lives longer. Revoking sessions (admin plugin) or changing the password still signs a device out.

The email form has a checkbox "Mantener la sesión iniciada", ticked by default. Unticked, the session lasts at most 1 day (its cookie also ends when the browser closes) and is not extended, for shared computers. It used to be unticked by default, so email sign-ins silently got 1 day (#203). Rejected: removing the checkbox, because then a shared computer has no short session. Google sign-in has no checkbox and always gets 90 days.

### Passkeys to sign in, not an app lock

**Verified.** "Sign in with fingerprint" is a passkey (`@better-auth/passkey`) that replaces the password or Google at sign-in (#253). A lock when the app opens was rejected: sessions last 90 days, so it would add friction without adding security, as the session cookie stays valid behind it.

- **Adding needs a sign-in from the last 24 hours** (Better Auth's default `freshAge`). A passkey is a new, lasting way into the account, so an old or forgotten session must not be able to create one. Most sessions are older, so the profile asks to sign in again instead of failing.
- **Adding and signing in require user verification** (fingerprint, face or PIN), so a stolen security key is not enough alone. The plugin checks it on the server since 1.7.16 because we pass `userVerification: 'required'` (`getPasskeyOptions`), so removing that line turns the check off. Before that we checked both answers ourselves; that code was removed (the user's decision). The browser tests cover both refusals.
- **Hidden on previews,** like Google: a passkey belongs to one hostname and each preview has its own.
- **The production hostname is now fixed in practice.** The `rpID` is the hostname of `NEXT_PUBLIC_APP_URL`. Changing it makes every saved passkey useless, and members would have to add them again.

### Dónde verla is stored, refreshed in batches by an external cron

**Verified.** Providers are read from the database, not from TMDB on each page view. cron-job.org calls the sync because Vercel cron frequency is limited on this plan, and each call only refreshes the stalest batch so it fits cron-job.org's 30 s timeout. A failed TMDB call leaves the movie's sync date alone, so the next run retries it. `MovieWatchProviders.providers` is JSON in a `TEXT` column because `zod-prisma-types` generates broken code for Prisma `Json` fields with Prisma 7.

### Scheduled jobs run on cron-job.org

**Verified.** The scheduled jobs (`daily-events`, `watch-providers`, `event-reminders`) are called by cron-job.org; `vercel.json` has no crons. Why: Vercel's free plan fired the events job about 40 minutes late, after midnight in Argentina, so "tomorrow" was a day later than intended and Sentry recorded a missed run every day. The events message goes out at 22:00 Argentina time, with a second call at 22:20 as the retry; a claim per event date keeps it to one message.

Rejected: Vercel cron, and Vercel Schedules (beta, 15-minute window on this plan).

### Event reminders go out one hour before

**Verified** (user approved the plan). The lead time is one hour (user's answer). cron-job.org calls the route every 5 minutes, so a reminder arrives 55 to 60 minutes before the event, at about 8,600 calls a month (about 0.9% of Vercel's free allowance). Events at exactly 00:00 Argentina time get no reminder: picking a day in the calendar fills the time with 00:00, so an event left like that would remind people at 23:00 the night before. The 22:00 message still lists them. There is no Sentry cron monitor, because it would add about 8,600 check-ins a month; send failures already reach Sentry, and cron-job.org's failure notifications cover a job that stops responding.

Text messages (`sendMessage`) time out after 10 s, so a hung post releases its claim and is retried. The trade-off: if Telegram posted but answered late, the retry posts twice. Albums have no timeout, because Telegram fetches the posters first and a late answer may mean the album was posted.

### Availability is queried from a normalized offers table

**Verified.** The sync keeps writing the JSON text that the detail section reads, and also writes `MovieWatchOffer (movieId, country, providerId, kind)` plus a `WatchProvider` catalogue. Filtering inside the `TEXT` JSON would need raw `::jsonb` casts in every query (and `Json` columns break `zod-prisma-types`); a narrow indexed table keeps the MAM filter and ¿Qué veo hoy? plain Prisma `some` filters that fit inside cached functions. The migration backfills the table from the stored JSON, skipping rows that do not parse.

### Pickable services come from TMDB's per-country list, ordered by our data

**Verified.** The profile picker shows TMDB's providers for the member's country, ordered first by how many club movies a provider carries on subscription there, then by TMDB's display priority. Stored data only was rejected: a newly picked country (the first member in `UY`, say) would have an empty list until the cron had gone round once, which can take days, and that is exactly when someone first opens the settings. If TMDB fails, the stored list is used and the failure is not cached. Which movies count as available still comes only from stored offers.

### With services picked, only those services count (free is not free everywhere)

**Verified.** The first ¿Qué veo hoy? plan counted a free or ads offer on any provider as available even when the member had picked services ("free is free"). Reversed on 2026-12-16: members expect to see only what they can watch on their own services, so with services picked a movie qualifies only through a picked provider, whatever the offer kind. With none picked, any subscription, free or ads offer in the country still counts. The MAM "En mis servicios" filter shares the same function, so the two cannot drift apart.

### ¿Qué veo hoy? hides what the member already saw

**Verified.** Seen means "La vi" or an IMDB LTA rating; "No vista" does not count, because the member has not seen it. Hiding is the default on `/que-veo` and the home card, with a "Mostrar las que ya vi" switch. The section "De IMDB LTA" lists released movies only (no scores, counts or ranks), so it respects the rule that scores stay hidden until `RATING_CLOSED`.

### ¿Qué veo hoy? gets movie data and plain filters before a text box

**Verified** (user's answers, 2026-12-29, issue #215). The issue asks for a box where members type what they feel like watching. Such a box can only search what the app stores, and it stored no length, keywords or Spanish plot. So those are stored first (by the watch-providers job, which already calls TMDB for every movie), together with plain filters, which need no AI. Several genres mean all of them, because "comedia romántica" is one kind of movie; several countries or decades mean any.

### The watch-providers job fills missing genres, directors and countries

**Verified** (user approved the plan, 2026-12-30). An import keeps a movie when the separate TMDB details call fails, so filters never find it (22 movies on 2026-12-30). The job that already calls TMDB for every movie fills each kind that is empty. Rejected: a one-off script against production (would not cover future failures), and rewriting all genres and directors every round (heavier requests, and it would overwrite stored data for no need).

### One set of movie filters, and two genres mean both everywhere

**Verified** (user's answers, 2026-12-29, issue #232). MAM and lists took **any** of several genres while ¿Qué veo hoy? took **all** of them. The same choice now means the same thing on every page: both, because "comedia romántica" is one kind of movie, and because a text box that fills these filters can only be trusted if the page it opens reads them the same way. Each page keeps its own URL names (`genre`, `country`, `director` on MAM and lists; `genero`, `pais`, `director` on ¿Qué veo hoy?) so old and shared links keep working with no redirects; the filters added since use one set of names.

### MAM has one box: the title first, and a description only on Enter or a tap

**Verified** (user's answers, 2026-12-29, issue #232). MAM takes descriptions in the title box it already had, not in a second one. A title wins: titles like "Drama", "Francia" or "1917" must keep finding their movie, so the server reads the text as a description only when no MAM title matches. It is read on Enter or with the button of an empty result, never while typing: half-written words would turn into filters, spend the member's daily model searches and send text outside without anyone asking.

Member names are removed from every text sent to the model, from MAM and ¿Qué veo? alike, because both go through one server file. They are the names of every account and every MAM and Top del Año participant, not only the MAM ones that "las que votó X" can filter by; if they cannot be read, nothing is sent. A lone last name shared by a member and a director is removed too: the parser already reads that director inside the app.

### A list's box drops the words it has no filter for, and offers the search elsewhere

**Verified** (approved plan, 2026-12-29, issue #232, for the box behaving as on MAM). Lists have no participant or availability filter, so "las que votó X" and "en mis servicios" are removed and ignored rather than refused: the rest of the phrase still means something, and a member name must never travel on as text for the parser or the model. When nothing else is left, the member is told it was not understood.

A list is small, so a description often finds nothing in it. The offer of MAM and ¿Qué veo? keeps the filters, so the member does not have to type the search again. A title goes to MAM only, because ¿Qué veo? has no title search.

### Ctrl+K offers ¿Qué veo? but never asks the model while typing

**Verified** (user's answer, 2026-12-29, issue #232, for the scope; the rest is the approved plan). The palette searches titles as the member types, so reading each partial text with the model would spend the daily searches on half-written words and send text outside without anyone asking. Only the app's parser runs then, and its link shows only when it is sure, because the member does not see the filters before choosing it. For anything else the member chooses to ask, unless a result really has the typed text in its title: title search is fuzzy, so "scorsese" finds "Scorned", and offering to ask only with no results would hide the offer there. The link opens ¿Qué veo? with all services, not only the member's own.

Rejected: listing the described movies inside the palette. The palette searches every stored movie, locked IMDB LTA candidates included, while ¿Qué veo? shows only MAM, published lists and released IMDB LTA movies; sending the member there keeps that rule in one place.

### ¿Qué veo hoy? text box: own parser first, then Gemma on Cloudflare's free plan

**Verified** (user's answers, issue #215). The box had to be totally free. A parser in the app reads the phrase first; only what it cannot read goes to Gemma 4 26B on Cloudflare Workers AI (Workers Free, account with no card). The database finds the movies, so a model can only pick filters. Without the key the box still shows and uses the parser alone, which replaces the issue's "hidden when no key is set", written before the app had a parser.

Free options, as their pages read on 2026-12-29:

| Option | What was found | Why not, or why |
| --- | --- | --- |
| Cloudflare Workers AI | 10,000 neurons a day; on Workers Free, over the limit calls fail with no charge. No training, zero retention. JSON schema not guaranteed. Card for the free plan: not stated. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/), [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) | **Chosen** |
| Groq | Strict JSON on gpt-oss-20b, no training (services agreement 4.2). The only published limit table is the Developer plan's (100 requests a day). Free limits and card: not stated. Two models were shut down in August 2026 | Free limits unknown |
| OpenRouter `:free` | 50 a day, 20 a minute. Provider and JSON support vary by model | Low and uneven |
| Mistral | Free mode has no API usage | No API |
| Hugging Face | No monthly credit for free users; Docker Spaces need PRO | Not free |
| Gemini Flash-Lite | Free; content is used for products and human reviewers may read it. Free limits: not stated. Not allowed for apps offered in the EEA, Switzerland or the UK | Members' text would be read |
| Vercel AI Gateway | $5 a month, needs a payment method on the team. Free model list: not found. What happens when it runs out: not stated | Needs a card |
| Model in the browser | Qwen3-0.6B is a 570 MB download; Llama 3.2 1B needs about 879 MB of GPU memory; iPhone WebGPU from iOS 26; Chrome's built-in model is desktop only and needs 22 GB free | Too heavy for phones |
| Model run by the app | Vercel Hobby has 4 CPU-hours a month (1 vCPU, 2 GB), and going over can pause the site. Oracle Always Free may reclaim idle machines | No room |

Scores, on invented phrases (none from members), judged by hand, not by an automated check:

- Parser prototype, on 30 phrases written after it was frozen: 12 right by exact match.
- With themes, on 30 new phrases: parser alone 15 right, 5 correct but incomplete, 5 empty, 5 with a wrong filter. Parser plus Gemma (13 of the 30 needed it): 20 right, 4 incomplete, 3 empty, 3 wrong.
- Gemma's median answer was 2.5 s; 3 of 30 took over 4 s. Hence a time limit and the parser fallback.
- The wrong ones were the parser being sure and wrong, so typo matches now count as unread, and phrases like "viajes en el tiempo", "mi vieja" and "poca historia" got their own rules. The table test now passes 17 of those last 30 phrases in full with the parser alone, 8 incomplete and 5 empty; that is not a clean measure, since the rules were written after seeing them.
- The finished search with Gemma, on the same 30: 21 right, 7 incomplete, 2 empty, none with a wrong filter. Also not a clean measure, and hardly any of them had a negation: the review then found that "que no dure más de dos horas" and "que no sea de terror" gave the opposite filter. In that run 4 of the 13 Gemma calls passed 4 s and fell back to the parser; across five runs that day 16 of 91 calls (18%) did. So the user raised the limit from 4 s to 8 s: with 8 s, 2 of 36 calls got no answer in time. A slow search waits longer, but fewer end with no filter.
- After fixing negations, 24 new phrases, eight of them with a negation, written without looking at the code: 21 right (an exclusion that no filter can express is not counted against it), 2 incomplete, 1 with a wrong filter ("estoy triste, quiero reírme" gave Comedia and Drama).

**Negation is left to the model.** Parser rules for negation kept giving opposite filters across two reviews, while Gemma alone, on 24 such phrases, answered 21 in time, 20 of them right and none inverted. Dropping only the clause with the negation was not enough either: a third review found lists ("que no sea de terror, suspenso o drama") and refusals after a comma ("terror, mejor no") inverted. So the parser reads only a few simple forms, and nothing else from a phrase with a negation: losing a wanted filter is acceptable, an inverted one is not. With this rule, 20 new phrases with negations on the real model: none inverted, 15 right, 2 with an extra 100-minute limit, 3 with no filter (2 of them because Gemma took over 4 s). The parser-alone scores above were measured before this rule and are higher than what it reads now.

Rejected: the model for every search (slower, spends the allowance on phrases the parser reads); searching the stored Spanish plots (they added noise); the model's keywords unchecked (several matched no movie, such as "sad ending" or "nordic noir").

### Profiles show LTA nominations only after the season closes, never scores

**Verified** (user's answer). A member profile shows trivia wins always and the member's IMDB LTA nominations only when the phase is `RATING_CLOSED`. Before that the section is not rendered, so nothing hints at nomination lists mid-season. Scores, rating counts and rankings never appear on a profile. Profiles exist only for users with an account. `User.slug` is set once so links stay stable; the route accepts the user id as a fallback when assignment failed, and slug assignment runs in `user.create.after` so sign-up can never fail because of it.

Rejected: showing the member's own scores after close (same rule as Estadísticas: personal stats, not on a page others open); showing nothing from LTA (nominations are public once the season is over).

### Member profiles show movies in common, without a number

**Verified** (user's answers, #210). Another member's profile starts with "Coinciden en" (movies you both picked) and "De sus elegidas, te faltan" (their picks you have not seen), to give members a reason to open profiles and suggestions that come from a person. It compares with posters only: no number, percentage or ranking. Only public picks and the viewer's own seen marks and ratings are used, so "Seen marks are private" holds. A viewer with no public picks still sees "te faltan".

Rejected for now: "Con quién coincidís más" (#210), and any count or percentage of the match.

### Favourites are a ranked podium of 3 plus 5 runners-up, in their own table

**Verified** (user's answers). To set the profile apart from Letterboxd's four favourites, a member ranks three movies, each with an optional note, and keeps up to five runners-up in "Casi entran". A movie put into a full podium pushes the last one down instead of refusing, so nothing is lost. `MemberFavorite` is its own table: favourites have no year, season or publish step, and give no points.

Rejected: four or five favourites (four is Letterboxd's), and reusing MAM top picks or a `List` (MAM picks come from imports and count for the league; a list is collaborative and goes through review).

### Sentry: no session replays

**Verified.** Replays record what members see, which in this app includes IMDB LTA scores that members must not see before `RATING_CLOSED`, and they eat the free plan's quota. Errors, a user id and stack traces are enough for a club of this size.

### Sentry collects stack traces, error messages and the member id, nothing else

**Verified.** `@sentry/nextjs` v11 dropped `sendDefaultPii`; by default it sends IPs, request and response bodies, cookies, query strings, DB query parameters and rows, and stack-frame local variables. In this app those carry passwords, the VIP code, reset-token links and IMDB LTA scores. `SENTRY_DATA_COLLECTION` turns every category off except the `user-agent` header, and `SentryUser` sets only the member id. `referer` was allowed until 2026-12-30: its value is sent whole, and on `/mam` the URL holds what the member typed. For the same reason `beforeSendSpan` cuts the query string from `http.target`. The object must list every key, so a new SDK category fails typecheck until someone decides on it. Exception messages and server `console.error` arguments are still sent whatever `dataCollection` says, so never `console.error` a request payload, a password or a score.

### Server `console.error` is captured instead of instrumenting each catch

**Verified.** About 70 server call sites catch an error, `console.error` it and return a friendly message, so Sentry would never see them. `captureConsoleIntegration` on the server and edge reports them with no change to those call sites. The browser is excluded because its `console.error` is mostly React warnings and extension noise. Server actions go through `serverAction`, which does the `console.error` itself inside `Sentry.withScope` so the event carries the tag `action: <name>` (see "One wrapper for server action errors").

### One wrapper for server action errors

**Verified.** Production replaces a thrown server action message with React #441, so 20 actions showed members a generic error instead of "Ya puntuaste esta película". The rest returned `{ ok, error }` through three helpers that disagreed on whether an internal message reaches the UI, and Sentry had no action context. Every `'use server'` export except the sign-up `verifyVipCode` now returns `serverAction({ name, fallback }, fn)` (`src/lib/errors.ts`). An `AppError` is an expected failure: its message is shown and nothing is sent to Sentry, so it does not use up the free quota. Anything else is a bug: it is logged with `console.error` inside `Sentry.withScope` (tag `action`), which the existing console capture turns into one event, and the member sees the action's own Spanish fallback. Next.js control-flow errors (`redirect`, `notFound`, ...) are rethrown. A guard test keeps new actions from skipping the wrapper; its allowlist is only `verifyVipCode`, which runs before sign-in and returns a plain boolean.

**Admins see only known errors.** Admin-only actions used to pass any raw message to the UI (`toFailure(..., { exposeMessage: true })`, the bonus `failure()` helper and `runTriviaAction`), which could show database or TMDB internals. Now an admin sees the same thing a member does: an `AppError` message, or the action's fallback while the real error goes to Sentry. Failures an admin should read became `AppError` in the data layer (trivia, bonus nomination, lote and list rules), and a failed Telegram send is `No se pudo enviar a Telegram: <detail>`, where the detail is the Telegram error's own message and never what was sent. Bonus nomination, lote rotation, list opening and the list announcement resend keep their own wording ("…pero Telegram falló…", "No se pudo enviar el anuncio de Telegram"); other Telegram sends use `No se pudo enviar a Telegram: <detail>`. Only the Telegram send itself is turned into a known error, so a database error around it reaches Sentry and the admin sees the fallback. Non-admin attempts on admin actions all say `No autorizado`.

Rejected: `next-safe-action` (a dependency for a 40-line helper); calling `Sentry.captureException` next to the console capture (two events per bug).

### TMDB images bypass Vercel image optimization; previews do not optimize images

**Verified.** The Hobby plan includes 5,000 image transformations a month and reached 5,501 in Dec 2026; new ones then fail with HTTP 402. Nearly all of them were TMDB posters and provider logos, which TMDB's CDN already serves at fixed sizes. `AppImage` gives those images a loader that requests the closest TMDB size directly, so they cost nothing and still scale responsively. Supabase, Letterboxd and `/brand` images keep Vercel optimization. Preview deployments set `images.unoptimized` (`VERCEL_ENV === 'preview'`): previews share that allowance with production. Previews now have their own database ("Previews run on their own Supabase project") and still do not optimize: the allowance is the same project's.

Rejected: a global `loaderFile` (`images.loader: 'custom'` may stop `/_next/image` working for the other hosts); changing `imageSizes` / `deviceSizes` (new widths make the remaining images transform again).

### Lock down the Supabase Data API in a migration

**Verified.** The Supabase anon key is public (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, Realtime only), and Supabase's default grants let `anon` use the Data API on every `public` table, including `user`, `account` and `session`. Migration `supabase_rls_lockdown` enables RLS on every table, revokes `anon`/`authenticated` grants except `SELECT` on the three Realtime tables, and adds SELECT-only policies there. The app connects as the table owner, which bypasses RLS, so never use `FORCE ROW LEVEL SECURITY`. Role-naming statements are guarded because CI and fresh local Postgres without `scripts/db/supabase-roles.sql` have no such roles.

Rejected: hand-run SQL (drifts after a reset), disabling the Data API in the dashboard only (not versioned).

### Less JavaScript up front: CSS film slate, `MotionProvider` next to what animates

**Verified.** Every page downloaded `motion` (through `MotionProvider` in the root layout and the film slate) and Zod (through `instrumentation-client` and the profile dialog in the header). The film slate is now plain CSS keyframes in `globals.css`, with the same look and timing and no download, and each component that uses `motion` wraps itself in `MotionProvider`. The profile dialog and the event edit dialog load on demand, and the browser sets Zod's `jitless` through `zod/v4/core`. Zod still loads on pages that have their own forms. These numbers are about what a page needs to start (`/home` went from 597 KB to 401 KB compressed). Next still preloads the pages behind visible menu links in the background, after the page's own scripts: the menu brings Zod back that way (Calendario, ¿Qué veo?, IMDB LTA), and on desktop also `motion` (Oscalos).

Rejected: lazy-loading the `motion` slate (the first click would wait for the download, or play no slate).

### Browser tests run nightly, with outside hosts refused

**Verified.** `.github/workflows/nightly-e2e.yml` runs `pnpm test:e2e` once a night and opens or comments one issue when it fails. The app under test is the built app on a throwaway Postgres, and every app process is refused any host but this machine, so a test can never send a Telegram message or an email. One request does leave: the build downloads the Google Fonts of `next/font/google` (Turbopack does it in native code), so an outage there can fail a night. It runs two servers from one build because what `/home`, the calendar and IMDB LTA show depends on the date and the phase, and both ends of a season must be covered in one run.

Rejected: running them on every PR (the build and the tests take minutes, and a PR run should finish in under 90 s); test credentials for the outside services (they can still send, and they make the run flaky).

**Lighthouse rejected (#212).** Page weight is read with Playwright (`tests/e2e/weight.spec.ts`). Lighthouse adds about 20 MB of dependencies, needs real images, and its scores vary between runs.

## Rejected

| Idea | Why it lost |
| --- | --- |
| Rate inside Telegram | The site is the ballot. The bot nudges. |
| Scheduled IMDB LTA batches | Admins open the next lote when the club is ready. |
| Solo-nominator lock | Members rate the whole released set, including their own nominations. |
| Live public ranking during the season | Promedios were confusing and spoiler-y. Wait for `RATING_CLOSED`. |
| Cron trivia, or trivia copy generated from stats | A person writes the game. Stats stay on the admin page. |
| Auto-generated trivia clues from TMDB | Too obvious. Clues are written by hand. |
| Prisma → Drizzle | **Unverified** as an explicit rejection in transcripts. The app is Prisma-only. Do not start a port without a new decision. |
| Supabase Auth | Login, sessions, and roles are Better Auth rows in `public`. |
| GitHub Action as the only production migrator | It can run beside a deploy and fight it. |
| Native app or Capacitor WebView wrapper | Needs a new API and second UI; WebViews break Google sign-in. The TWA/PWA load the real site. |
| Links to torrent sites (YTS) or Stremio piracy add-ons | Linking knowingly to infringing copies is a legal risk, and Google Play can pull the TWA for it. "Dónde verla" uses legal providers instead. |
| "Con quién coincidís más" and a match score between members | Out for now (#210). Profiles compare with posters only. |
| Database reset as a data-repair tool | It destroyed MAM reviews once. Re-import instead. |
