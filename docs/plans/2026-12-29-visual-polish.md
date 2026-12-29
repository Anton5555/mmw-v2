# Visual polish: LTA ranking, Top del Año landing, avatars

Part of issue #209.

## Goal

Fix five of the six visual problems in the issue: repeated titles, the off-palette ranking header, the empty Top del Año landing, its lost year, and stretched avatars.

## Answers and assumptions

- Each Top del Año card shows the first two posters of the list it opens, in that list's own order, so the card never disagrees with the page behind it. No points or "número 1" label: points tie, and Mejor vista and Duales have no winner.
- A year in the URL that isn't published, or isn't a number, falls back to the latest published year.
- "Same title" ignores case and surrounding spaces, as Revisar and the batch deck already do.
- The ranking heading keeps its size and loses the italic and heavy weight.

## Rules touched

- BUSINESS_LOGIC "Year top submissions", Visibility: picks of a year that is not published are never shown to anyone.
- IMDB LTA scores stay hidden from members until `RATING_CLOSED`. The ranking page's phase redirects do not change.
- DECISIONS "Film stock look": use semantic tokens; blue is a rejected colour.
- CONVENTIONS: posters use `posterSrc` and `AppImage`; state that survives a reload uses nuqs. No `useMemo`/`useCallback`.

## Changes

1. `src/lib/api/year-top.ts`: `getYearTopCovers()`, cached with the `year-tops` tag. One query over `YearTopMovieStats` (`totalPoints > 0`) limited to the years `getPublishedYears` allows, selecting only movie id, title, original title and language, release date and poster. Returns, per year and list, the first two movies in the order `getYearTopMovies` uses (points then title; Duales by release date then title). Hidden years never leave the server.
2. `src/app/(authed)/year-tops/page.tsx`: load the covers and pass them to the hero. Nothing else, to stay clear of `feat/page-skeletons`.
3. `src/components/year-tops-hero.tsx`: year from `useQueryState('year', parseAsInteger)`, replace history, no server round trip. Cards show two posters: beside the text on phones, above it from `md`. A list with no movies keeps the text only. Posters are decorative (`alt=""`); year buttons get `aria-pressed`.
4. `src/lib/original-title.ts`: `distinctOriginalTitle(movie)` returns the original title, or null when it repeats the title. Use it in the ranking, nomination builder, nominación extra panel, admin nominations, admin ratings, Crear lista and `MovieSearch`. Where the line also has the year or IMDb ID, the separator goes away with the title.
5. `src/app/(authed)/imdb-lta/ranking/page.tsx`: header box on `bg-card`, `border-border`, `text-primary` and `text-muted-foreground`; heading not italic.
6. `src/components/ui/avatar.tsx`: `object-cover` on `AvatarImage`.

## Tests

First, in `src/lib/api/year-top-submission.integration.test.ts`:

- covers leave out a year whose season is `OPEN` or `CLOSED`, even with stats and picks, and include it once `PUBLISHED`;
- covers match the first two movies of `getYearTopMovies` for each list, Duales included.

Then unit tests: `distinctOriginalTitle`, and the hero (year read from the URL, clicking a year writes it, an unpublished year falls back to the latest).

## Browser test

`/year-tops` at phone and desktop width: change year, open a list, go back, reload, `?year=2026` (an open season locally). `/imdb-lta/ranking`, a movie search, `/mam` and `/miembros` avatars.

## Docs

BUSINESS_LOGIC "Year top submissions", Visibility: add the `/year-tops` posters to the list of places that show published years only.

## CI time

Two integration tests and two small unit files, about 1 s in the slowest job. No new dependency.

## Out of scope

- Poster loading placeholders, the sixth item: the issue stays open for them.
- Other skeletons. Only the `/year-tops` one changes, to match the taller cards.
