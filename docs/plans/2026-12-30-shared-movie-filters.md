# One set of movie filters for ¿Qué veo?, MAM and lists

Part of issue #232 (first of four PRs). Size: Large (more than five files, shared by three pages). No text box and no AI in this PR.

## Goal

On MAM and on a list, members can also filter by decade and length, and the same filters mean the same thing on every page. This is the base for the text box on MAM (PR 2) and lists (PR 4): it can only set filters that the page understands.

## Answers and assumptions

- User (2026-12-29): two genres mean **both** in the whole app. This changes MAM and lists, which took any.
- User: work goes on without stopping for approval of each plan. The plan ships in the PR.
- Several directors, countries, decades or themes still mean **any** of them, as today.
- URL names stay as they are on each page: `genre`, `country` and `director` (several) on MAM and lists; `genero`, `pais` and `director` (one) on ¿Qué veo?. Old links keep working, with no redirects. The new ones use the ¿Qué veo? names everywhere: `decada`, `duracion`, `tema`, `desde`, `hasta`, `minutosMin`, `minutosMax`.
- Theme, exact years and exact minutes have no control on MAM and lists, as on ¿Qué veo?. They work from the URL and show as chips. PR 2 sets them.
- Genres and countries show in Spanish on MAM and lists, with the labels ¿Qué veo? uses. Values in the URL do not change.
- Unknown URL values are ignored, as on ¿Qué veo?. Today MAM shows no movies for them.
- Active filters show as removable chips under the bar at every size, with "Quitar filtros". They replace the summary inside the phone drawer.

## Rules touched

- Filters only narrow a page: which movies belong to MAM, a list or a member's picks does not change. Availability, "Ocultar las que vi", title, IMDb ID and participant filters combine with them as before.
- Lists keep their current access rules.
- Filter state lives in the URL. `requireSession` comes before data reads. Member data is never read inside `'use cache'`. No `useMemo`/`useCallback`.
- `loadMoreMoviesAction` takes client input, so it validates the filters with Zod. Zod must not reach the browser bundle through the shared file.

## Changes

1. **Shared file.** Move the generic part of `src/lib/que-veo-filters.ts` to `src/lib/movie-filters.ts`: type `MovieFilters` (with `directors: string[]`, any of them), the empty value, genre and country labels, decade and length options, cleaning, `hasMovieFilters` and `movieFilterWhere`. `que-veo-filters.ts` keeps only the mapping to and from the ¿Qué veo? URL names. Add the same mapping for MAM and lists. Update every import; leave no re-exports behind.
2. **URL**, `src/lib/searchParams.ts` and `src/lib/hooks/useListMoviesParams.ts`: the seven new params on MAM and lists, defined once and shared by the server loader and the client hook.
3. **Queries.** `getMamMovies` and `getUserMamPicks` (`src/lib/api/mam.ts`, `src/lib/validations/mam.ts`) and `getListMovies` (`src/lib/api/lists.ts`) take one `filters` value and use `movieFilterWhere` under `AND`, instead of three copies of the genre, director and country parsing. `load-more-movies.ts` validates it with a Zod schema in `src/lib/validations/`.
4. **UI.** Take the chips out of `que-veo-filters.tsx` into one shared component. `mam-movie-filters.tsx` and `list-movie-filters.tsx` get Década and Duración (one choice; picking it clears exact minutes), Spanish labels, and the chips. MAM participants keep a chip with their avatar.
5. **Pages.** `/mam`, `/mam/my-list`, `/mam/special-mentions` if it uses these filters, and `/lists/[id]` clean the URL values and pass them on, including the Suspense key. The long lists of directors and keywords are read only when the URL needs them, unless the page already loads them. "Mi lista" links between pages keep every filter (today they lose the country and all but the first genre).

## Tests

Tests first, one per rule:

- integration, MAM: two genres need both; decade edges; length, and a movie with no stored length never matches; theme; filters combine with title, participant and availability; a movie with no picks never appears.
- integration, lists: two genres need both; decade and length; a movie of another list never appears; the count matches.
- integration, `getUserMamPicks`: country and decade narrow the member's picks.
- unit: old MAM and list links (`genre`, `director`, `country`) give the expected filters; unknown values are dropped; the same filters come out of a ¿Qué veo? URL and a MAM URL.
- unit, `load-more-movies.test.ts`: filters reach the query; a wrong type is refused.
- Existing ¿Qué veo? tests keep their assertions; only names change.

Add cases to existing files where one fits.

## Browser test

Built-in browser, local database: on MAM and a list, pick and remove each filter, two genres, no results, an old link, "Mi lista" paging, "cargar más" on a list with a filter, phone width; ¿Qué veo? still filters and searches. Then the MAM, list and smoke specs of `pnpm test:e2e`.

## Docs

- BUSINESS_LOGIC: the filter meaning becomes one app-wide rule; MAM and "User lists" point to it; "unlike the MAM genre filter" goes away.
- DECISIONS: why two genres mean both everywhere, and why each page keeps its URL names.

## CI time

A few integration cases in existing files and one small unit file: about 1 to 2 seconds. No new dependency or job.

## Out of scope

The text box on MAM and lists, Ctrl+K, Top del Año filters, excluding a genre.
