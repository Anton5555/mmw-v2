# Global movie search (Ctrl+K / Cmd+K)

**Status:** planned 2026-12-15, not approved for build yet. **Size: Large** (schema change: a new extension and two indexes on `Movie`; touches the shared movie sheet used by every feature).

## Goal

From any signed-in page, a member presses Ctrl+K (Cmd+K on Mac) or taps a magnifier in the top bar, types part of a title, an original title or an IMDb id, and opens that movie's shared detail sheet. It searches every `Movie` row we have (MAM, lists, year tops, IMDB LTA, Oscar nominees), never TMDB.

## Decisions

- **Entry points:** Ctrl+K / Cmd+K anywhere under `(authed)`, plus a search icon button in the top bar on every screen size (user's answer). `/` is not bound (it would fight text inputs).
- **Library:** `cmdk`, through the existing shadcn wrapper `src/components/ui/command.tsx` (`CommandDialog`, `CommandInput`, `CommandList`, `CommandItem`, `CommandEmpty`). No new dependency.
- **Which movie-detail context opens:** the sheet keeps the page's own context when the movie belongs to it (on a list page, a movie of that list opens with the list as context). Otherwise the movie's **primary home** is used, in this order:
  1. MAM, when `mamTotalPicks > 0` → `/mam/movie/[id]`
  2. the first `PUBLISHED` list that contains it → `/lists/movie/[id]?listId=…`
  3. a year top pick → `/year-tops/movie/[id]`
  4. an IMDB LTA nomination → `/imdb-lta/movie/[id]`
  5. anything else (e.g. only an Oscar nominee) → `/year-tops/movie/[id]`, whose loader accepts any movie.

  The body is the same `MovieDetail` in every case (MAM picks, tops, lists, Dónde verla); the context only decides the "Abrir página completa" link and the list breadcrumb. No context ever shows IMDB LTA scores (DECISIONS "One movie detail component").
- **Bug this fixes on the way:** today `MovieSheetHost` derives `kind` from the pathname and falls back to `mam`, and `getMamMovieDetailData` returns `null` for a movie with no MAM picks. Opening a non-MAM movie from `/calendar`, `/home` or `/oscars` would show "No se pudo cargar la película." The server action falls back to the any-movie loader instead.
- **Search behaviour:**
  - Query of 2+ characters (trimmed), debounced ~200 ms in the client, max 10 results.
  - An IMDb id (`IMDB_ID_REGEX`, `tt` + digits) is an exact `imdbId` lookup.
  - Otherwise: substring match (`ILIKE '%q%'`) on `title` or `originalTitle`, **or** trigram word similarity (`q <% title`, `q <% "originalTitle"`), so "cienaga" finds "La ciénaga" and one typo still matches.
  - Order: title/originalTitle starts with the query first, then `GREATEST(word_similarity(q, title), word_similarity(q, "originalTitle"))` desc, then `mamRank` asc nulls last, then title.
  - No TMDB import from here. An unknown IMDb id just shows the empty state. Importing stays in the list and nomination flows.
- **Efficiency:** `pg_trgm` GIN indexes on `Movie.title` and `Movie.originalTitle`. They serve both `ILIKE '%q%'` and `<%`. The table is a few thousand rows today (assumption, not measured: the local DB was not running), so a seq scan would also be fine now; the index keeps it flat as IMDB LTA seasons and collaborative lists add movies, and it is what makes the similarity operator cheap.
- **Result row:** poster thumbnail, display title (original title when `originalLanguage === 'es'`, same rule as the sheet), year, and at most one quiet tag: `MAM #12` if ranked, else `En listas`, else nothing. No IMDB LTA tags (no "nominada", no counts).

## Rules touched

- CLAUDE.md: authenticate inside every server action; actions return `{ ok, error }` for expected failures; React Compiler on (no `useMemo`/`useCallback`).
- DECISIONS "One movie detail component": the palette opens the same `MovieDetail`; no new detail component.
- DECISIONS "Hide group scores until the rating phase closes" / "Estadísticas shows only personal stats": results never carry IMDB LTA ratings, counts or ranks.
- DECISIONS "Filter state lives in the URL": the palette's query is transient UI and does **not** go in the URL; the opened movie does (`?movie=`), as today.
- DECISIONS "Prisma, two URLs" / CONVENTIONS "Database": create-only migration, reviewed SQL, applied locally; production migrates on deploy.

## Changes

1. **Schema + migration `movie_title_trigram_search`.**
   - `prisma/schema.prisma`, model `Movie`:
     ```prisma
     @@index([title(ops: raw("gin_trgm_ops"))], type: Gin, map: "Movie_title_trgm_idx")
     @@index([originalTitle(ops: raw("gin_trgm_ops"))], type: Gin, map: "Movie_originalTitle_trgm_idx")
     ```
   - Do **not** enable the `postgresqlExtensions` preview feature. Prisma 7 ignores extensions without it, so the extension is created by hand at the top of the migration: `CREATE EXTENSION IF NOT EXISTS pg_trgm;` followed by the two `CREATE INDEX … USING GIN (… gin_trgm_ops)` statements Prisma generates.
   - After `pnpm db:migrate:deploy` locally, run `prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --shadow-database-url …` (or `pnpm db:migrate:create check` and confirm it is empty, then delete it): there must be no drift.
   - **Check before building (stop and report if it fails):** `embedded-postgres` (integration tests) ships `pg_trgm`. If it does not, the integration step changes; ask before improvising.
   - **For the user before merge:** in Supabase, Database → Extensions, see whether `pg_trgm` is already installed and in which schema. If it lives in `extensions`, the migration's `IF NOT EXISTS` is a no-op and `gin_trgm_ops` must resolve through the migration role's `search_path` (Supabase's default includes `extensions`). Put this in the PR body.
2. **Data access** — `src/lib/api/movie-search.ts` (new):
   - `searchMovies(query: string, limit = 10): Promise<MovieSearchResult[]>` with `prisma.$queryRaw` (tagged template, parameters bound, never string-concatenated). `MovieSearchResult = { id, title, originalTitle, originalLanguage, year, posterUrl, mamRank, inPublishedList }`. `inPublishedList` via `EXISTS (SELECT 1 FROM "MovieList" ml JOIN "List" l … WHERE l.status = 'PUBLISHED')`.
   - Pure helpers, unit-testable: `normalizeSearchQuery(raw)` (trim, collapse spaces, cap at 100 chars, escape `%` `_` `\` for `ILIKE`), `isImdbIdQuery`.
   - `getMoviePrimaryHref(movieId): Promise<string | null>`: the order in Decisions, one query with `EXISTS` subselects.
   - No `'use cache'`: queries are cheap, the key space is unbounded (every keystroke), and stale results after a list add would look broken.
3. **Server action** — `src/lib/actions/movies/search-movies.ts` (new, `'use server'`):
   - `searchMoviesAction(raw: string): Promise<{ ok: true; results: MovieSearchResult[] } | { ok: false; error: string }>`.
   - Authenticate first (`auth.api.getSession`), then Zod-parse (`z.string().trim().min(2).max(100)`; a too-short query returns `{ ok: true, results: [] }`, not an error), then search.
4. **Sheet context fallback** — `src/lib/actions/movies/get-movie-sheet-data.ts`, `src/lib/api/movie-detail.ts`, `src/components/movie/movie-sheet-host.tsx`:
   - In the action: for `kind === 'mam'`, when `getMamMovieDetailData` returns `null`, load `getYearTopMovieDetailData(movieId)` and set `fullPageHref` from `getMoviePrimaryHref`. For `kind === 'list'` with a `listId` the movie is not in, same fallback for the href. Return `fullPageHref?: string` in `MovieSheetData`.
   - In the host: prefer `data.fullPageHref` over the pathname-derived `fullPageHref(...)`.
5. **Palette UI** — `src/components/movie/movie-search-palette.tsx` (new, client):
   - `CommandDialog` with `shouldFilter={false}` (the server ranks), `CommandInput` placeholder **"Buscá una película por título o ID de IMDb"**.
   - Global `keydown` listener: `(e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)` → `preventDefault()` and toggle. Ignore while an IME composition is active.
   - Fetch through `searchMoviesAction` inside `startTransition`; drop out-of-order responses (keep the latest query in a ref and compare).
   - Enter / click on a result: close the dialog, then `useOpenMovieSheet()(id)`. Ctrl/Cmd+Enter: `router.push(primaryHref)` (the action can return the href per row, or fetch it on demand; pick per-row only if it stays one query).
   - States and copy:
     - empty input: **"Escribí al menos 2 letras."**
     - loading: spinner in the input row, the list keeps the previous results.
     - no results: **"No encontramos esa película."** and, under it, **"Buscamos solo entre las películas que ya están en la app."**
     - error: **"No se pudo buscar. Probá de nuevo."**
     - footer hint (desktop only): **"Enter abre la ficha · Ctrl+Enter abre la página"** (show ⌘ on Mac).
   - `DialogTitle` (sr-only): **"Buscar película"**.
6. **Top bar button + mount** — `src/components/shared/top-nav.tsx`, `src/app/(authed)/layout.tsx`:
   - Magnifier icon button (`aria-label="Buscar película (Ctrl+K)"`, `Search` from lucide) to the left of `NavUser`, visible at every width, 40 px touch target.
   - Mount `<MovieSearchPalette />` once in the authed layout next to `<MovieSheetHost />`. Open state lives in the palette; the button talks to it through a tiny context or a `CustomEvent('open-movie-search')` (prefer the context).
7. **Docs** (same PR): ARCHITECTURE "Data access" gets one line on `movie-search.ts` and the trigram indexes; BUSINESS_LOGIC gets a short "Búsqueda de películas" section (DB only, no TMDB, primary-home order, no LTA data in results).

## Tests

Tests first for the product rules (one per rule, named after it):

- `searchMovies never returns IMDB LTA fields` — the result type and the SQL select list contain no rating, skip or nomination data (unit, snapshot of the selected column names).
- `getMoviePrimaryHref prefers MAM, then a published list, then year tops, then IMDB LTA` (integration, `tests/integration/factories.ts`): one movie per branch, plus an Oscar-only movie that falls back to `/year-tops/movie/[id]`. An `OPEN` list does not count as "in a list".
- `sheet data for a movie without MAM picks opened on a MAM-context page loads instead of failing` (unit for the action with mocked loaders).

Other tests:

- `src/lib/api/movie-search.test.ts` (unit): `normalizeSearchQuery` escapes `%`/`_`, trims, caps length; `isImdbIdQuery`.
- `src/lib/api/movie-search.integration.test.ts`: substring match on title and originalTitle; accent/typo tolerance ("cienaga" → "La ciénaga"); prefix matches sort first; IMDb id exact lookup; limit respected; a `%` in the query matches literally.
- `src/lib/actions/movies/search-movies.test.ts`: unauthenticated → `{ ok: false }`; 1-character query → empty results without hitting the DB.
- `src/components/movie/movie-search-palette.test.tsx` (`// @vitest-environment jsdom`): Ctrl+K and Meta+K open it; selecting a result calls the open-sheet hook with the id; empty-state copy.

## Docs

ARCHITECTURE (data access line), BUSINESS_LOGIC (new short section). No DECISIONS entry unless the user rejects something during review.

## Out of scope

- Searching people (participants, members), lists or events. Member search may come with the profile page plan (`2026-12-15-member-profile.md`).
- Importing from TMDB in the palette.
- Recent searches or "recently opened" history.
- Search over directors, genres or years.

## Overlap with other work

- Feature 5 (member profile) adds links but no search; if members should become searchable later, this palette is the place (a second `CommandGroup`).
- Feature 7 (seen tracking) could add a seen check to result rows later; not in this plan.
