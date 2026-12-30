# Search a list in your own words

Part of issue #232 (last of four PRs), on top of `feat/palette-text-search`. Size: Large (new server action, more than five files).

## Goal

The title box on `/lists/[id]` also takes a description, as on MAM: "terror de los 80 que no vi". When a list has nothing for the filters, it offers the same search on MAM and on ¿Qué veo?.

## Answers and assumptions

- User (2026-12-29): one box, title first; the text is read as a description only when no title matches. Work goes on without approving each plan.
- Same behaviour as MAM: read only on Enter or with the "Buscar «…» como descripción" button of the empty result, never while typing. "Title matches" means a movie **of this list**.
- "Que no vi" turns on "Ocultar las que vi", which lists have. Lists have no participant or availability filter, so "las que votó X" and "en mis servicios" are taken out of the text and ignored. If nothing else is left, the member sees "No entendimos la búsqueda. Probá con los filtros."
- The app never adds the list's name, id or movies to what the model gets: only the typed text, without member names. A list name the member types is ordinary text ("Terror argentino") and is not removed.
- The offer shows when filters are on and nothing is left, with links that carry the same filters: "Buscar en MAM" and "Buscar en ¿Qué veo?" (all services, `disponible=pais`). A title goes to MAM only, because ¿Qué veo? has no title search. Seen movies stay hidden on MAM if they were hidden here.

## Rules touched

- Lists that are not published keep their access rules. The action answers only whether a title matches, for a list the member can open.
- BUSINESS_LOGIC "Text box": member names never reach the model, one daily limit for the whole app, the text is not stored or logged.

## Changes

1. **Shared client code.** Generalise `src/components/mam/description-search.tsx` (hook, button, note) and the description box props of `mam-movie-filters.tsx`, so MAM and lists use one copy. No behaviour change on MAM.
2. **Action** `src/lib/actions/lists/search.ts`: `searchListAction(listId, text)`: sign-in, valid id, list exists, title check in the list (same condition as the grid), then the shared reading. The part shared with `searchMamAction` lives in one place.
3. **Page and filters** `lists/[id]/page.tsx`, `list-movie-filters.tsx`, `list-movie-grid.tsx`: the box, the privacy note, the button, the offer. "Cargar más" and filters keep working.
4. **Links** built on the server from the accepted filters, with the existing serializers.

## Tests

Tests first, one per rule: sign-in; a list that does not exist; a title of the list wins and calls neither the parser nor the model; a title that is only in another list does not count; the same phrase gives the same filters as MAM and ¿Qué veo? (`phrases.fixture.ts`); "que no vi"; ignored words; the model gets the typed text without member names and nothing about the list; the offer links; MAM's tests pass unchanged. One integration test for the title check, in the existing lists file.

## Browser test

Built-in browser, local database, a long list: a title, two descriptions, "que no vi", nothing found and both links, "Cargar más" after a description, phone width with the filter drawer, a list that is still open. MAM again: a title, a description, the button.

## Docs

BUSINESS_LOGIC (Text box, Lists), ARCHITECTURE (Text box), DECISIONS (why ignored words are dropped, why the offer keeps the filters).

## CI time

Unit tests and one integration case, about 2 seconds. No dependency or job.

## Out of scope

Mi lista, special mentions, participant pages, Top del Año, IMDB LTA.
