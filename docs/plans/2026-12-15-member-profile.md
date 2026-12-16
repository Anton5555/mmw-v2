# Member profile page (`/miembro/[slug]`)

**Status:** approved 2026-12-15, built. **Size: Large** (schema change with a backfill on `user`, touches the Better Auth create hook, and must respect the Estadísticas / LTA visibility rules).

> **Build note (2026-12-16):** the build now uses both dependencies. Closed Oscar rows use `isEditionClosed` from `src/lib/api/oscars-archive.ts` (the local copy was removed) and link to `/oscars/archivo/<year>` (the archive has no per-member param, so the edition page itself). The Vistas section uses `getSeenProgress(userId)` read separately in the page, outside `getMemberProfile`'s cache.

## Goal

Every member with an account gets a page that gathers what they did across the club: their MAM picks and reviews, their year tops, the lists they own or added movies to, their Oscalos results by edition, their trivia wins, how much of the MAM top they have seen, and, once the IMDB LTA season is closed, the movies they nominated. It never shows IMDB LTA scores, rating counts or rankings.

## Decisions

- **Who gets a profile (user's answer):** only `User` rows (account holders). MAM and year-top participants without an account keep only their existing pages (`/mam/participant/[slug]`, year-top participant filter).
- **IMDB LTA on the profile (user's answer):** trivia wins always; **the member's nominations, without any scores or counts, only when the phase is `RATING_CLOSED`**. Never: that member's own scores, anyone's averages, rating counts, rankings, skips, Quiero ver pins, lote progress. Before `RATING_CLOSED` the section is absent (not "hidden until…", just not rendered), so nothing hints at nomination lists mid-season.
  - Nominations include `PHASE1` and `BONUS` rows; shown as a poster grid ordered by title, with no "también la nominaron" and no nomination counts.
  - Assumption: `ImdbLtaConfig` is a single season today, so "the season" is the current config. If a later season model appears, this section shows the latest closed season only.
- **Seen (from the seen-tracking plan):** counts only (**"Vio {n} de las {total} del top MAM"**, **"{n} en todo MAM"**). On your own profile the same block reads **"Viste…"**. If seen tracking is not built yet, the block is not rendered.
- **Slugs:** a new `User.slug` (unique, nullable), set once and never changed by a rename, so links stay stable.
  - Backfill, in the migration SQL: the linked `MamParticipant.slug` if any; else the linked `YearTopParticipant.slug` (first by `createdAt`) if not taken; else a slug from `name` (lowercase, accents folded with `translate`, non-alphanumerics → `-`, trimmed); collisions get `-2`, `-3`… by `createdAt`.
  - New users: Better Auth `databaseHooks.user.create.after` calls `assignUserSlug(user.id, user.name)` in a `try/catch` that only logs; sign-up must never fail because of a slug.
  - Route lookup: `/miembro/[slug]` finds the user by `slug`; if none, tries it as a user `id` and, when that user has a slug, redirects to the slug URL. So a user whose slug failed to assign is still reachable, and links can be built with `slug ?? id`.
  - Reusing the MAM slug means a member's MAM and profile URLs look alike (`/mam/participant/anton` and `/miembro/anton`), which is the point.
- **Who can see a profile:** any signed-in member. Banned users (`banned = true`) → `notFound()`.
- **Year tops:** the member's `YearTopParticipant` rows linked by `userId` (there can be several participants per user: `YearTopParticipant.userId` is unique, so in practice one). Grouped by year, newest first: **"Top 10"**, **"Mejores vistas"**, **"Peores 3"**, with `isTopPosition` marked as **"#1"**. Each block links to `/year-tops/[type]?year=…&participants=<participantSlug>`.
- **Lists:** two groups. **"Sus listas"**: lists with `ownerId` = member, any status, with the existing **Abierta** / **En revisión** badges. **"Aportó a"**: lists where the member added at least one movie (`MovieList.addedById`), with **"{n} películas"**; excludes lists they own. Old ownerless lists never count for anyone (owner unknown, DECISIONS "Collaborative lists").
- **Oscalos:** one row per edition the member voted in, newest first: **"{year} · {score}/{categoriesWithWinner} · puesto {rank}"**, **"Ganador"** badge on a win. For an edition whose ceremony has not passed: **"{year} · Votó"** only (no picks, no score). Rows for closed editions link to the archive (`/oscars/archivo/[year]?miembro=<userId>`) when that plan is built; otherwise to `/oscars/results`.
- **Trivia:** **"Ganó {n} trivias"** and the list of solved games won (**"#{number} · {movie title}"**). Solved games' movies are already revealed in the group, so this leaks nothing.
- **MAM:** counts (**"{n} elegidas · {top} top · {menciones} menciones"**), then their picks as poster cards with review excerpts (top picks first, then by `mamRank`), first 12, and **"Ver todas"** → `/mam/participant/[participantSlug]`.

## Rules touched

- DECISIONS "Estadísticas shows only personal stats" and "Hide group scores until the rating phase closes"; CLAUDE.md "Easy to get wrong": no group scores, rating counts or rankings anywhere, not even anonymous totals.
- BUSINESS_LOGIC "Year tops": the MAM ↔ year-top slug mapping is unverified beyond the import scripts; the backfill only reads `userId` links, never guesses by display name.
- DECISIONS "Better Auth plus a server VIP gate": the create hook keeps `assertVipAllowed` in `before`; slug assignment goes in `after` and cannot block.
- CLAUDE.md: admin checks unaffected (no admin-only content on the profile); authenticate in every page/action.
- BUSINESS_LOGIC intro: games stay separate; no combined "club score".

## Changes

1. **Schema + migration `user_slug`.** `prisma/schema.prisma`, model `User`: `slug String? @unique` with a doc comment (stable, set once; see BUSINESS_LOGIC "Perfil"). The migration adds the column, runs the backfill described in Decisions (plain SQL with CTEs and `row_number()` for collisions), and creates the unique index after the backfill. Review the SQL on a local copy (`pnpm db:migrate:deploy` against `mmw_dev`) and check: every user has a slug, no duplicates, linked MAM participants' slugs carried over.
   - Better Auth: `slug` is a DB column Better Auth does not know about; nothing in `auth.ts` `user.additionalFields` is needed because the app reads it through Prisma. Confirm the adapter does not choke on the extra nullable column (it does not for `watchCountry`).
2. **Slug helper** — `src/lib/users/slug.ts` (new): `slugifyName(name)` (pure: NFD + strip diacritics, lowercase, non-alphanumerics → `-`, collapse, trim, max 40, fallback `miembro`), `assignUserSlug(userId, name)` (tries `slugifyName`, then `-2`…`-20`, catches unique violations `P2002`). `src/lib/auth.ts`: call it in `user.create.after` inside `try/catch` with `console.error`.
3. **Data access** — `src/lib/api/member-profile.ts` (new):
   - `getMemberBySlugOrId(param)`: `{ id, slug, name, image, createdAt, banned }`.
   - `getMemberProfile(userId)`: runs these in `Promise.all` and returns plain card fields (no Prisma rows to the client):
     - `mam`: the linked `MamParticipant` (slug, counts, first 12 picks with review excerpt).
     - `yearTops`: picks by year and type.
     - `lists`: owned + contributed (counts via `groupBy` on `MovieList` where `addedById`).
     - `oscars`: ballots with edition (year, ceremonyDate, isActive) and score; rank per edition computed with the same tie rule as `getOscarLeaderboard` (extract a shared pure `rankScores` helper rather than calling the full leaderboard per edition). `isEditionClosed` from the archive plan if built; otherwise a local copy of the same rule, unit-tested, to be merged.
     - `trivia`: solved games where `winnerUserId = userId` (number, movie title).
     - `ltaNominations`: **only when** `getImdbLtaPhase() === 'RATING_CLOSED'`; movie id, title, poster. The query selects nothing from ratings or skips.
     - `seen`: `getSeenProgress(userId)` (counts only) when seen tracking exists.
   - Caching: `getMemberProfile` is `'use cache'` with `cacheTag(\`member:${userId}\`, 'mam', 'oscars', 'lists', 'imdb-lta-phase')` and `cacheLife('hours')`. Mutations that change a member's sections call `updateTag` for the tags they own: list add/remove/approve → `lists`; oscars set-winners/submit-ballot → `oscars`; trivia solve → `member:${winnerUserId}`; phase change (`update-phase.ts`) → `imdb-lta-phase`. MAM changes come from scripts, so `cacheLife('hours')` is the bound there. The seen block is read separately (per-user `seen:` tag) so marking a movie does not need the member tag.
4. **Page** — `src/app/(authed)/miembro/[slug]/page.tsx` (+ `_components/`):
   - Suspense + `getCurrentSession` like other authed pages. Unknown/banned → `notFound()`. Id param with a slug → `redirect('/miembro/' + slug)`.
   - Header: avatar (`ParticipantAvatar` style), name, **"En el club desde {mes} de {año}"** (`User.createdAt`, `es-AR`). On your own profile, a button **"Editar perfil"** that opens the existing profile dialog.
   - Sections in this order, each hidden when empty (no empty-state noise on someone else's profile): Vistas, MAM, Top del Año, Listas, Oscalos, Trivia, IMDB LTA (nominations, closed season only). Section titles: **"Vistas"**, **"MAM"**, **"Top del Año"**, **"Listas"**, **"Oscalos"**, **"Trivia"**, **"IMDB LTA · sus nominaciones"** (own profile: **"tus nominaciones"**).
   - Own profile with nothing at all: **"Todavía no hay nada tuyo por acá. Marcá películas como vistas o sumá una a una lista abierta."**
   - Breadcrumb label: the member's name.
5. **Links to profiles** (build `href = /miembro/${slug ?? id}` with one helper `memberHref(user)`):
   - `src/components/shared/nav-user.tsx`: menu item **"Mi perfil"** above the profile-dialog item.
   - `src/app/(authed)/mam/participant/[slug]/page.tsx`: **"Ver perfil"** in the header when the participant has `userId`.
   - `src/components/year-tops/participant-header.tsx`: same, when linked.
   - Oscar leaderboard rows (`oscar-results-view.tsx`): the name links to the profile.
   - List detail owner / "Agregada por {name}" (`list-collab-panel.tsx`, list movie grid): the name links to the profile.
   - Trivia scoreboard on `/imdb-lta/admin/trivia` is admin-only; leave it.
6. **Docs:** BUSINESS_LOGIC new section "Perfil de miembro" (what is shown, what never is, the LTA nominations-after-close rule, slugs); DECISIONS entry "Profiles show LTA nominations only after the season closes, never scores" with rejected options (own scores after close; nothing from LTA); ARCHITECTURE feature map row and `User.slug` note; CLAUDE.md "Easy to get wrong" one line: profile LTA section must stay score-free and phase-gated.

## Tests

Tests first (product rules):

- `profile never includes IMDB LTA scores, rating counts or rankings` — `getMemberProfile` output contains no rating/average/count fields even when ratings exist for the member (integration with ratings seeded; assert on the serialized output keys, like the Estadísticas test that group fields do not change output).
- `LTA nominations appear on a profile only in RATING_CLOSED` — one test per phase (`NOMINATION_OPEN`, `NOMINATION_CLOSED`, `RATING_OPEN` → absent; `RATING_CLOSED` → present).
- `profile seen block is counts only` (shared with the seen plan).
- `Oscar picks of an edition whose ceremony has not passed are not on the profile` — only "Votó".
- `slug assignment never blocks sign-up` — `assignUserSlug` throwing inside the `after` hook is caught (unit with mocked prisma).
- `banned members have no profile` — loader returns null → notFound.

Other tests:

- `slug.test.ts`: `slugifyName` on accents ("Martínez" → "martinez"), emoji/only symbols → `miembro`, length cap; `assignUserSlug` retries on `P2002`.
- `user_slug` backfill: integration test applying the backfill statements to seeded users (linked MAM participant, linked year-top participant, colliding names).
- `member-profile.integration.test.ts`: contributed lists exclude owned ones and ownerless lists; Oscars rank ties match `getOscarLeaderboard`; trivia wins only `SOLVED`.
- Route: an id param redirects to the slug.

## Docs

BUSINESS_LOGIC, DECISIONS, ARCHITECTURE, CLAUDE.md (step 6).

## Out of scope

- A members index page (`/miembros`) and member search in the Ctrl+K palette (possible follow-up in the search plan).
- Editing the slug.
- Profiles for participants without an account (user's answer).
- Any IMDB LTA data beyond trivia wins and closed-season nominations.
- Comparisons between members.

## Overlap with other work

- **Feature 1, Top del Año 2026 submission** (other session): if members now submit their year top in the app, the submission probably creates or links a `YearTopParticipant` with `userId`. The profile reads by `userId`, so it picks those up; it should not depend on how feature 1 names participants. If feature 1 adds cache tags for year tops, include them in `getMemberProfile`'s tags.
- **Feature 3, IMDB LTA season recap** (other session): the recap and the profile's nominations section both unlock at `RATING_CLOSED`. Keep them consistent: neither shows per-member scores unless the recap's own plan says otherwise; if it introduces a season id, the profile should filter nominations by it.
- **Seen tracking** (`2026-12-15-seen-tracking.md`) and **Oscalos archive** (`2026-12-15-oscalos-archive.md`): provide the Vistas block, `isEditionClosed` and the archive links. Suggested build order: archive, seen, then profile.
