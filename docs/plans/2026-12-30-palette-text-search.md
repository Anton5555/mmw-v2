# Search in your own words from Ctrl+K

Part of issue #232 (third of four PRs), on top of `feat/mam-text-search`. Size: Large (shared search action on every page, more than five files).

## Goal

Typing "thriller coreano" in Ctrl+K offers "Buscar: Suspenso · Corea del Sur", which opens ¿Qué veo? with those filters. Finding a movie by its title stays exactly as fast and always comes first.

## Answers and assumptions

- User (2026-12-29): the row opens **¿Qué veo? showing all services** (`disponible=pais`), not only the member's own. Work goes on without approving each plan.
- **While typing, only the parser runs.** No model, nothing leaves the app, no daily search is counted.
- **Row A, "Buscar: …"**: shown when the parser read the whole text with certainty (nothing left over, no typo guess, no negation). It goes under the title matches and names the filters with the same words as the chips.
- **Row B, "Buscar «…» en ¿Qué veo?"**: shown when the parser is not certain and no result has the typed text inside its title or original title (ignoring accents and case), so fuzzy look-alikes such as "Scorned" for "scorsese" do not hide it. Only choosing it may call the model, with the same action, member-name scrub and daily limit as the box on ¿Qué veo?. Not shown for one word under 4 letters or for an IMDb ID. When nothing is understood, the palette stays open and says so.
- Row B carries the Cloudflare note when the model key is set.
- The typed text never goes in a URL: row B resolves the filters first and then navigates.
- Described movies are never listed inside Ctrl+K: it searches every stored movie, locked IMDB LTA candidates included.
- The rows are never the default highlight while a title, command or list matches. With no other row, Enter on row A works, and Enter on row B counts as choosing it.

## Rules touched

- BUSINESS_LOGIC "Búsqueda y atajos (Ctrl+K)" and "Text box". Results never carry IMDB LTA data.
- ¿Qué veo? shows only what it shows today: MAM, published lists and released IMDB LTA movies.
- The parser and word lists stay on the server, so no page downloads more script for them.

## Changes

1. **Server.** `searchMoviesAction` also returns the row: `{ kind: 'filters', href, labels }`, `{ kind: 'ask' }` or null. It must be the same request, because the browser runs server actions one after another. The title search and the lists the parser needs load at the same time; a failure in the second part gives null and never affects the titles. A parser-only function in `src/lib/movie-text-search/` decides certainty.
2. **Labels.** One function names a set of filters for both the chips and this row, so they cannot drift. Country names come from the server.
3. **Palette** `movie-search-palette.tsx`: the group "Buscar en ¿Qué veo?" under Películas, pending and error states, keyboard and screen reader support as the other rows.

## Tests

Tests first, one per rule:

- unit, action: typing never calls the model or the rate limiter, whatever the text (run `phrases.fixture.ts`); title matches come back unchanged with and without a row; a failing parser list still returns the titles; an IMDb ID gives no row.
- unit: a certain phrase gives the same filters as ¿Qué veo? gives for it; leftovers, typo guesses and negations are not certain.
- component: row order under the titles; row A navigates with `disponible=pais`; row B calls the action only when chosen, shows the note, and keeps the palette open on "No entendimos la búsqueda"; a late answer to an old text shows nothing.

## Browser test

Built-in browser, local database: "drive", "thriller coreano", "scorsese", "drama", one phrase for row B, one nobody understands, keyboard only, phone width. Compare the time of a title search before and after (same query, several times).

## Docs

BUSINESS_LOGIC "Búsqueda y atajos (Ctrl+K)"; DECISIONS: why the palette never calls the model while typing and never lists described movies.

## CI time

A few unit tests, about 1 second. No dependency or job.

## Out of scope

Lists (PR 4), opening MAM from the palette, showing described movies in the palette.
