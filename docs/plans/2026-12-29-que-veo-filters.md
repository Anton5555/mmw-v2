# ¿Qué veo hoy?: movie data and plain filters

Part of issue #215 (first of two PRs). Size: Large (schema change). No AI in this PR.

## Goal

On `/que-veo`, members can narrow the three sections by genre, country, decade and length. The same change stores each movie's length, TMDB keywords and Spanish plot, which the text box in the second PR will search.

## Answers and assumptions

- User: everything must be free, so no paid API. User: store keywords and plots in this PR too.
- Sample of 300 club movies on TMDB: 100% have runtime, 95% keywords, 98% a Spanish plot.
- Keywords and plots are stored but not shown or searched yet. The second PR uses them.
- Several genres: a movie must have **all** of them (Comedia + Romance = romantic comedies). Several countries or decades: **any** of them. The MAM filter keeps its own "any genre" rule. Confirmed by the user.
- Length is one choice: "Hasta 90 min", "Hasta 2 horas", "Más de 2 horas". A movie without a stored length never matches a length filter.
- Genre and country names are shown in Spanish. The URL and the database keep the English genre name and the country code.
- No new tables: three columns on `Movie`, so there are no new RLS rules.

## Rules touched

- Availability, seen movies and the LTA pool stay as documented in BUSINESS_LOGIC "Mis servicios and ¿Qué veo hoy?". Filters only narrow each section: never locked or open-lote movies, scores, counts or ranks.
- Filter state lives in the URL (DECISIONS). `requireSession` or the existing session check comes before data reads. No `useMemo`/`useCallback`.
- Session and member data are never read inside `'use cache'`.

## Changes

1. **Schema**, migration `movie_runtime_keywords_overview`: `Movie.runtime Int?`, `Movie.keywords String[] @default([])` (TMDB keyword names, English, lower case), `Movie.overviewEs String?`. Additive only. `prisma/schema.prisma`, `prisma/migrations/`, generated Zod types.
2. **TMDB**, `src/lib/tmdb.ts`: replace `getMovieWatchProviders` with one call that returns watch providers, runtime, keywords and the Spanish plot (`append_to_response=keywords,translations,watch/providers`), so the job makes no extra requests. Plot: `es-MX`, then any other Spanish translation with text. Runtime 0 becomes null. 404 keeps today's behaviour for providers and leaves the new columns untouched; any other failure writes nothing.
3. **Sync**, `src/lib/api/watch-providers.ts`: `writeMovie` also writes the three columns, in the same transaction. Batch size, order and the cron route stay the same. All 2,415 movies take about 17 batches.
4. **Filters**, new `src/lib/que-veo-filters.ts` (pure, no Zod in the browser): genre labels in Spanish, decade and length options, cleaning of URL values (unknown values are dropped, lists are deduplicated and sorted), and `queVeoFilterWhere(filters)`.
5. **Query**, `src/lib/api/watch-availability.ts`: `getQueVeoMovies` takes optional `filters`, combined with `AND` in each section, including the totals. The home card passes none.
6. **URL**, `src/lib/searchParams.ts`: `genero`, `pais`, `decada`, `duracion`.
7. **Page**, `src/app/(authed)/que-veo/page.tsx` and new `_components/que-veo-filters.tsx`: filter row under the seen switch (existing `FilterCombobox`), removable chips, "Quitar filtros". Changing a filter returns every section to page 1. "Elegí por mí", "Ver más", the seen switch and the "todos los servicios" links keep the filters. With filters and no results: "No hay nada con estos filtros." and "Quitar filtros". Skeleton updated to match. `que-veo-card.tsx` is not touched.

## Tests

Tests first (one per rule):

- integration, `watch-availability.integration.test.ts`: all genres must match; any country and any decade; length limits, and unknown length excluded; filters combine with services and seen movies; filters never bring back open-lote or locked LTA movies; totals match the filtered sections.
- unit, `que-veo-filters.test.ts`: unknown URL values dropped, every genre has a Spanish label, decade edges (1999/2000).
- unit, `watch-providers.test.ts`: the three columns are written; a failed call writes nothing; a 404 leaves them alone; runtime 0 is null; plot fallback.

## Browser test

Free port (not 3000), local database only. Flows: pick and remove each filter; two genres; filters with "Ver más", the seen switch and services; no results; reload and Back keep the state; phone width; home card and MAM filters still work. Not tested: production data.

## Local database

The shared Postgres (5433) gets the migration (additive), and one local run of the sync function fills the new columns from TMDB. It also refreshes streaming offers there. The cron route is not called.

## Docs

- BUSINESS_LOGIC: the filter rules. ARCHITECTURE: what the watch-providers job now stores.
- DECISIONS: why movie data and plain filters come before the text box. The free-options comparison and the choice of parser or model go in the PR that builds the text box.
- ARCHITECTURE also notes that the Prisma client omits `Movie.keywords` and `Movie.overviewEs` by default (`src/lib/db.ts`), so they never reach client components or cache entries; a query that needs them asks for them.

## CI time

A few integration cases in an existing file and one small unit file: about 1 to 2 seconds. No new dependency or job.

## Out of scope

The text box, any AI model, a director filter, showing plots or keywords, changes to the MAM filters.
