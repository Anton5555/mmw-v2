# IMDb ID in the MAM and Top del Año search box

## Goal

The desktop search box on MAM and Top del Año says "Buscar por título o IMDB..." but only set the `title` filter, which was compared with titles only. Typing an IMDb ID such as `tt0068646` found nothing. It should find the film.

## Answers and assumptions

- Partial IDs (`tt00686`) narrow the results too, like the phone "IMDB ID" field (approved by the user).
- The phone "Título" field shares the filter, so it accepts IDs as well (approved).
- `tt` alone and plain numbers (`1917`) stay title searches.

## Rules touched

- DECISIONS "Filter state lives in the URL": unchanged, the box still writes only `title`.
- `title` and `imdb` keep combining with AND.

## Changes

1. `src/lib/api/movie-search.ts`: `titleSearchWhere(title)`. `tt` plus digits (any case, trimmed) matches `imdbId`; anything else matches title or original title as before.
2. `src/lib/api/mam.ts`: use it in `getMamMovies`, `getUserMamPicks` and `getSpecialMentions`.
3. `src/lib/api/year-top.ts`: use it in both branches of `getYearTopMovies` (Duales and the rest).

Each call wraps the helper in `AND: [...]`, so the separate `imdb` filter cannot overwrite the `imdbId` key.

## Tests

Unit cases for the helper in `src/lib/api/movie-search.test.ts`; the existing integration suite, because queries changed. One integration case in `src/lib/api/watch-availability.integration.test.ts`: an ID as `title` finds the film through `getMamMovies`, and adding a different film's ID as `imdb` returns nothing.

## Docs

`docs/BUSINESS_LOGIC.md`, MAM section: one paragraph on what the search box matches and how it combines with the IMDB ID filter.

## Browser test

Built-in browser: search by full ID, partial ID, title and an ID with no match on MAM and Top del Año; clear the filters; Mi lista, Menciones especiales, Duales; the phone drawer.

## CI time

Three in-memory unit tests: no measurable change.

## Out of scope

UI copy, pasted IMDb URLs, the list search, the command palette.
