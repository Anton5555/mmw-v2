# Seen tracking ("La vi")

**Status:** planned 2026-12-15, not approved for build yet. **Size: Large** (new table, new write action, a new visibility rule).

## Goal

A member can mark any movie in the app as seen and unmark it. They see their progress where it means something: "Viste 63 de las 100 del top MAM" on MAM, "Viste 12 de 50" on a list, and on their profile. Other members see only the counts on that member's profile, never which movies.

## Decisions

- **Privacy (user's answer):** counts visible to other members, titles private. Concretely:
  - Your own seen marks (which movie ids) are only ever loaded for the signed-in user.
  - Another member's profile may show aggregate counts (`seenInMamTop`, `seenInMamTotal`, `seenTotal`). No API returns another user's seen movie ids, and no page lists another member's seen titles, posters or "también la vio".
  - No per-movie "N miembros la vieron" either: that would leak titles by elimination in a small club and is a club-wide figure nobody asked for.
- **Where to mark (user's answer):** a **"La vi"** toggle in the movie detail (full page and sheet), and a small check button on MAM and list poster cards. Year-top cards and IMDB LTA screens get nothing (LTA has its own "No la vi" skip, which is a different game).
- **Separate from IMDB LTA (rule):** rating an LTA movie does not mark it seen, an LTA skip does not unmark it, and no LTA table is read to compute progress. BUSINESS_LOGIC: "Do not reuse one feature's points as another's."
- **Separate from MAM picks:** picking a movie in MAM does not mark it seen automatically. Assumption: picks come from imports, not from members in-app, and auto-marking would make the first progress number feel invented. The user can override this at approval.
- **Progress definitions:**
  - "top MAM": movies with `mamRank <= 100` and `mamTotalPicks > 0`. `mamRank` is a dense rank, so ties can make this more than 100 movies; the copy always uses the real denominator (`Viste 63 de las 104 del top 100 MAM` only when the count differs from 100; otherwise `Viste 63 de las 100 del top MAM`).
  - "MAM": movies with `mamTotalPicks > 0` (the main grid's set).
  - A list: its `MovieList` rows (any status; the badge already tells open from published).
- **Undo:** unmarking deletes the row. No history, no date shown. `createdAt` is stored for later use only.

## Rules touched

- BUSINESS_LOGIC intro: MAM, year tops, lists, Oscars and IMDB LTA are different games.
- DECISIONS "Revisar is four exclusive piles" / "Quiero ver is a pin on a skip": seen is not a fifth pile and not an LTA concept; nothing in `src/lib/api/imdb-lta*.ts` changes.
- CLAUDE.md: authenticate in every action, `{ ok, error }` results, no manual memoization.
- CONVENTIONS: don't pass whole Prisma rows to client components.

## Changes

1. **Schema + migration `movie_seen`.** `prisma/schema.prisma`:
   ```prisma
   /// A member marked this movie as seen. Private: only counts are shown to others.
   model MovieSeen {
     id        Int      @id @default(autoincrement())
     userId    String
     movieId   Int
     createdAt DateTime @default(now())
     user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
     movie     Movie    @relation(fields: [movieId], references: [id], onDelete: Cascade)

     @@unique([userId, movieId])
     @@index([movieId])
   }
   ```
   Back-relations `seenBy MovieSeen[]` on `Movie` and `moviesSeen MovieSeen[]` on `User`. Purely additive; no backfill.
2. **Data access** — `src/lib/api/movie-seen.ts` (new):
   - `getSeenMovieIds(userId): Promise<number[]>` — `'use cache'`, `cacheTag(\`seen:${userId}\`)`, `cacheLife('days')`. Only ever called with the session user's id (enforced by callers; see tests).
   - `getSeenProgress(userId): Promise<{ mamTop: { seen, total }, mam: { seen, total }, all: number }>` — counts only, one `$queryRaw` or three `count` calls in `Promise.all`. `'use cache'`, `cacheTag(\`seen:${userId}\`, 'mam')`, `cacheLife('hours')` (MAM ranks only move on `mam:refresh-scores`).
   - `getListSeenProgress(userId, listId): Promise<{ seen, total }>` — same tags plus `list:${listId}`.
   - This file never exports a function returning another user's ids. The profile page calls `getSeenProgress(profileUserId)`, which is counts only.
3. **Server action** — `src/lib/actions/movies/set-movie-seen.ts` (new):
   - `setMovieSeenAction({ movieId, seen }): Promise<{ ok: true } | { ok: false; error: string }>`.
   - Auth → Zod (`movieId` positive int ≤ INT4 max, `seen` boolean) → `seen ? upsert : deleteMany` on `(userId, movieId)` (idempotent, a double click is harmless). Unknown movie → `{ ok: false, error: 'No encontramos esa película.' }` (catch the FK error code `P2003`).
   - `updateTag(\`seen:${userId}\`)`. No `revalidatePath` of shared pages: the seen layer is per user.
4. **Movie detail toggle** — `src/components/movie/movie-hero.tsx` (or a new `seen-toggle.tsx` used there), `movie-detail.tsx`, the four full-page routes (`mam/movie`, `lists/movie`, `year-tops/movie`, `imdb-lta/movie`), and `get-movie-sheet-data.ts`:
   - Add `seen: boolean` to the sheet data and to each page's load (read `getSeenMovieIds(session.user.id)` and check membership, inside the existing Suspense boundary).
   - Client toggle with `useOptimistic`: outline eye icon + **"La vi"** when unseen, filled check + **"Vista"** when seen (`aria-pressed`). On failure, revert and toast the action's `error`, or **"No se pudo guardar. Probá de nuevo."**
   - Shown on the IMDB LTA movie route too: it is the shared detail, and marking seen there writes nothing to LTA.
5. **Poster cards** — `src/components/mam-movie-card.tsx`, the list grid card (`src/components/list-movie-grid.tsx` or its card), and their grid wrappers / pages (`mam/page.tsx`, `mam/participant/[slug]/page.tsx`, `mam/my-list/page.tsx`, `mam/special-mentions/page.tsx`, `lists/[id]/page.tsx`):
   - Pages load `getSeenMovieIds(userId)` in parallel with the movies (the movie query stays in its own cache; the seen ids are a separate per-user cache entry) and pass a `Set`-friendly `seenIds: number[]` down. Cards get `seen?: boolean` and an optional `onToggleSeen`.
   - A 32 px check button in the poster's top-right corner, visible always on touch, on hover/focus on desktop when unseen, always when seen. `aria-label`: **"Marcar como vista"** / **"Quitar de vistas"**. It must not trigger the card link (stopPropagation + `preventDefault`, and keep it outside the `<a>` so the sheet host's link catcher ignores it).
6. **Progress lines:**
   - `/mam` header: **"Viste {seen} de las {total} del top MAM"** with a thin progress bar; under it, small: **"{seen} de {total} en todo MAM"**. Hidden when `seen === 0` and replaced by **"Marcá las que viste con 👁 (eye icon) para ver tu progreso."**
   - `/lists/[id]` header: **"Viste {seen} de {total}"**.
   - Profile: counts block, built in the profile plan.
7. **Filter (small):** a **"Ocultar las que vi"** switch on the MAM grid and the list grid, nuqs param `ocultarVistas` (boolean). Implemented as `excludeMovieIds` passed to `getMamMovies` / `getListMovies` (part of the cache key, computed from the per-user seen ids in the page). Assumption: worth including because "¿Qué veo hoy?" wants the same exclusion; drop it at approval if not wanted.
8. **Docs:** BUSINESS_LOGIC new section "Vistas" (definitions above, privacy rule, separate from LTA); DECISIONS entry "Seen marks are private; only counts are public" with the rejected options (fully public, fully private, per-movie club counts); ARCHITECTURE feature map row.

## Tests

Tests first (product rules):

- `seen ids are only returned for the signed-in user` — the action and every page loader pass `session.user.id`; a unit test on the profile loader asserts it calls `getSeenProgress(profileUserId)` and never `getSeenMovieIds(profileUserId)` for someone else.
- `profile progress exposes counts, never titles` — the shape returned for another member has no movie ids or titles.
- `marking a movie seen does not touch IMDB LTA` — the action writes only `MovieSeen` (mocked prisma: no `imdbLtaSkip` / `imdbLtaRating` calls); and an integration test that an LTA rating does not create a `MovieSeen` row.
- `top MAM progress uses the real number of movies with mamRank <= 100` (integration: ties at rank 100 make the denominator 101).

Other tests:

- `set-movie-seen.test.ts`: unauthenticated → `{ ok: false }`; invalid id → `{ ok: false }`; seen twice is idempotent; unseen when not seen is a no-op; `updateTag` called with `seen:<userId>`.
- `movie-seen.integration.test.ts`: unique `(userId, movieId)`; cascade on user and movie delete; `getListSeenProgress` counts only that list.
- Card component test (jsdom): clicking the check does not navigate / open the sheet; `aria-pressed` reflects state.

## Docs

BUSINESS_LOGIC, DECISIONS, ARCHITECTURE (as in step 8).

## Out of scope

- Importing seen history from Letterboxd (CSV) — a possible follow-up; would write the same table.
- Seen dates, rewatches, diary.
- Seen state on year-top cards, IMDB LTA screens, Oscar nominees.
- Any club-wide "most seen" stat.

## Overlap with other work

- **Member profile** (`2026-12-15-member-profile.md`) shows the counts; build this first, or the profile ships without its "Vistas" block and adds it later.
- **¿Qué veo hoy?** (`2026-12-15-que-veo-hoy.md`) uses `getSeenMovieIds` to hide seen movies.
