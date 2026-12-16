# TMDB name search in the movie picker

## Goal
In the shared movie picker (`MovieSearch`), a member can find a movie we don't have yet by typing its name, not only by pasting its IMDb id. Our database is searched first, as today. When it finds nothing, the picker says it is searching TMDB and shows TMDB's matches. When it does find something, a "¿No está? Buscar en TMDB" row at the bottom runs the same TMDB search on demand. Picking a TMDB result imports the movie (the same import the IMDb-id path uses) and then selects it like any other result.

## Decisions
- **User:** applies to the shared `MovieSearch` (`src/components/movie-search.tsx`): Crear lista (`create-list-form.tsx`) and the open-list panel (`list-collab-panel.tsx`). The Top del Año member editor (`src/components/year-tops/my-top-editor.tsx`, merged in #142) also uses `MovieSearch`, so it gets this for free; the `MovieSearch` props stay unchanged and all three callers must keep working without edits.
- **User:** TMDB search runs automatically when the database search returns 0 matches; otherwise a "¿No está? Buscar en TMDB" row at the end of the list runs it on click (or Enter while highlighted).
- **Assumed:** the IMDB LTA nomination builder and the nominación extra search are untouched (nominations are past the deadline). `searchNominationsAction` stays DB-only.
- **Assumed:** TMDB search needs at least 3 characters and never runs for an IMDb-id query (that keeps the existing Enter flow).
- **Assumed:** nothing is written to the database when results are shown. The movie row is created only when the user picks a TMDB result.
- **User (after review):** only TMDB results already shown as DB rows are hidden (in the picker, by `tmdbId`). Other movies we have still show under "De TMDB", because stored titles are TMDB's default (English) title and the DB search can miss a Spanish query; picking one resolves to the existing row (by `tmdbId`, then `imdbId`), so no duplicate is created. Failed TMDB searches are not cached, and the "Buscar en TMDB" row doubles as retry after an error.
- **Assumed:** a TMDB result without an IMDb id can't be imported (our `Movie.imdbId` is required). It is found out on pick and returns `{ ok: false, error: 'Esta película no tiene ID de IMDb en TMDB, no la podemos agregar.' }`.
- **Assumed:** no extra per-user rate limiting. Both actions require a session, the client debounces, and the TMDB search result is cached by query for a few minutes (`"use cache"` + `cacheLife('minutes')`). TMDB's free tier has no daily quota.
- **Assumed:** at most 8 TMDB results, in TMDB's order (popularity relevance), titles in English (`language=en-US`; changed from `es-ES` after testing: members search foreign movies by English title and Spanish-language ones by original title).
- **Assumed copy (Spanish):**
  - loading: "No está en nuestra base, buscando en TMDB…"
  - section header: "De TMDB"
  - on-demand row: "¿No está? Buscar en TMDB"
  - no TMDB matches: "Tampoco la encontramos en TMDB. Pegá el ID de IMDb y apretá Enter."
  - TMDB error: "No pudimos buscar en TMDB. Probá de nuevo o pegá el ID de IMDb."
  - row while importing: spinner on that row (same `pendingId` pattern as today).

## Rules touched
- CLAUDE.md: authenticate inside every server action; server actions return `{ ok, error }` for expected failures (no thrown messages for the user); React Compiler is on, so no `useMemo` / `useCallback`.
- BUSINESS_LOGIC "Lists": adding to a list only creates `Movie` rows; never touches MAM, nominations or scores. Importing through TMDB keeps that.
- `excludedIds` behaviour stays: after a TMDB import, if the resolved movie id is in `excludedIds`, show the existing "Esta película ya está en la lista" toast and don't call `onSelect`.

## Changes
1. **`src/lib/tmdb.ts`**
   - `getImdbIdByTmdbId(tmdbId: number): Promise<string | null>`: `GET /3/movie/{id}/external_ids`; returns `imdb_id` or `null` (404, empty, error). Logged like the other helpers.
   - `searchMoviesCached(query: string)`: thin `"use cache"` + `cacheLife('minutes')` wrapper around `searchMovieByName` (keep `searchMovieByName` uncached; it is used by tests).
2. **`src/lib/validations/movies.ts`** (new, or the nearest existing movie validations file): `tmdbSearchQuerySchema` (trimmed string, min 3, max 100) and `tmdbIdSchema` (positive int).
3. **`src/lib/api/movies.ts`**
   - `TmdbSearchResult` type: `{ tmdbId, title, originalTitle, releaseDate: string | null, posterUrl: string }` (poster as full w185 URL or `''`).
   - `searchTmdbMovies(query)`: calls `searchMoviesCached`, maps and caps at 8. Returns `null` when TMDB failed. (The picker hides results already shown as DB rows.)
   - `importMovieByTmdbId(tmdbId)`: if a `Movie` with that `tmdbId` exists, return it; else `getImdbIdByTmdbId`, then `findOrCreateMovieByImdbId`. Returns `{ ok: true, movie } | { ok: false, error }`.
4. **`src/lib/actions/movies/search-tmdb.ts`** (new, `'use server'`): `searchTmdbMoviesAction(rawQuery)` → session check, `safeParse`, returns `{ ok: true, results } | { ok: false, error }`.
5. **`src/lib/actions/movies/import-tmdb-movie.ts`** (new, `'use server'`): `importTmdbMovieAction(tmdbId)` → session check, `safeParse`, `importMovieByTmdbId`; `{ ok, movie } | { ok: false, error }`. No role check: any member can already import by IMDb id.
6. **`src/components/movie-search.tsx`**
   - State for TMDB: `tmdbResults`, `tmdbStatus` (`idle | searching | done | error`). Reset whenever the query changes.
   - After the DB search for a query of ≥3 chars that is not an IMDb id returns 0 results, start the TMDB search automatically (same request-id guard so stale responses are dropped).
   - When DB results exist and TMDB hasn't run, render a "¿No está? Buscar en TMDB" row after them. It is part of keyboard navigation (last option).
   - Render TMDB results under a "De TMDB" header, same row layout (poster, title, original title · year), without the IMDb id line. They join the highlight/keyboard order after DB results.
   - Picking a TMDB result: set pending on that row, call `importTmdbMovieAction`; on error `toast.error(error)`; on success pass the movie through the existing `select` path (which handles `excludedIds`, `onSelect` and reset).
   - Replace the empty-state copy and loading copy per Decisions. The existing "Sin coincidencias…" message only shows if TMDB can't run (query < 3 chars).
   - Update the component's doc comment.

## Tests
- `src/lib/tmdb.test.ts`: `getImdbIdByTmdbId` returns the id, `null` on 404, `null` on empty `imdb_id`.
- `src/lib/api/movies.test.ts` (mocked prisma/tmdb, follow existing style): `searchTmdbMovies` maps and caps at 8; returns `null` when TMDB fails. `importMovieByTmdbId` returns the existing row when `tmdbId` is known; returns `{ ok: false }` with the Spanish error when TMDB has no IMDb id; otherwise calls `findOrCreateMovieByImdbId` with the IMDb id.
- Action tests (new `src/lib/actions/movies/tmdb-actions.test.ts`): both actions refuse without a session; reject a 2-char query / non-positive id with `{ ok: false }`.
- No component test required (no existing `MovieSearch` test); verify in the running app.

## Docs
- BUSINESS_LOGIC "Lists" (line ~41): picker searches our movies by name; with no match (or on "Buscar en TMDB") it searches TMDB by name; the movie is imported only when picked; IMDb id + Enter still works.
- DECISIONS: short entry "Movie picker falls back to TMDB name search": why (members had to look up IMDb ids), the limits (only on 0 matches or explicit click, cached, import only on pick, results without IMDb id can't be added), and that nominations stay DB-only.

## Out of scope
- IMDB LTA nomination builder and nominación extra search.
- Rate limiting beyond auth + debounce + cache.
- Showing TMDB results without IMDb id as disabled up front (would cost one TMDB call per result).
- Lista completa's paste-IMDb-ids flow.
