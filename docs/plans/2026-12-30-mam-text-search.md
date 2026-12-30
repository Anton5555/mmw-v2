# Search in your own words on MAM

Part of issue #232 (second of four PRs), on top of `feat/shared-movie-filters`. Size: Large (a server action that sends text outside, shared search code).

## Goal

On `/mam`, the search box also understands a description: "una de terror japonesa que no vi" becomes removable filters. Searching by title keeps working exactly as today.

## Answers and assumptions

- User (2026-12-29): **one box**, title first; the text is read as a description only when no title matches. Two genres mean both. Work goes on without approving each plan.
- **While typing, nothing changes:** the box filters by title or IMDb ID, and no description is read.
- **The description is read only on purpose:** with Enter, or with the button "Buscar «…» como descripción" that the empty result shows. With Enter, the server first checks for a MAM movie whose title matches. If there is one, the title search stays and nothing is sent anywhere.
- When a description is read, its filters replace the previous movie filters, the title box empties, and the chips show what was understood. The IMDb ID box on the phone is cleared too. "Ocultar las que vi" and availability stay unless the text sets them.
- **Words that set MAM's own filters** are read inside the app and removed first: "que no vi", "que no haya visto", "sin ver" turn on "Ocultar las que vi"; "en mis servicios", "que tenga en mis servicios" set availability to the member's services (only if they picked some).
- **Participants:** "las que votó X", "las que eligió X", "de la lista de X" set the participant filter, matching the display name, the slug or the linked user's name, without accents or case. An unknown name is ignored.
- **No participant name reaches the model**, even without those words: any participant name in the text is removed from what is sent, unless it is part of a director's name the parser recognised.
- The box is only on `/mam`. "Mi lista", special mentions and participant pages keep the title search alone.
- Text of up to 200 characters. It never goes in the URL as a description, and is not stored or logged. The title search still puts what is typed in the URL as `title`, as today; reading a description removes it.
- The same privacy note as ¿Qué veo? shows by the button, only when the model key is set.

## Rules touched

- BUSINESS_LOGIC "The text box": same parser, model, limits and fallbacks. **One daily limit of 20 model searches per member for the whole app**: MAM uses the same counter as ¿Qué veo?.
- Only the text and the allowed genres and countries leave the app: never participant names, seen movies, ids or scores.
- Filters only narrow MAM (`mamTotalPicks > 0`), so locked IMDB LTA movies cannot appear.
- `serverAction`, `requireUser` first, `AppError` for messages, `runAction` on the client. The parser and its word lists stay on the server.

## Changes

1. **General search.** Rename `src/lib/que-veo-search/` to `src/lib/movie-text-search/`, and `searchQueVeo` to a name that is not tied to a page. It returns `MovieFilters`. Move what both actions share (text checks, loading the lists, the model call and its daily counter) to one server file. The counter key does not change, so today's count is kept.
2. **MAM words**, new file in that folder: takes the text and the participants; returns the switches, the participant slugs, the text left to parse, and the text allowed to reach the model. Pure, no database.
3. **Action** `src/lib/actions/mam/search.ts`: checks for a title match among MAM movies (same condition as the grid), then reads the description. Returns either "it is a title" or the URL params. If nothing was understood: "No entendimos la búsqueda. Probá con los filtros."
4. **UI** in `mam-movie-filters.tsx` and `mam-movie-grid.tsx`: Enter in the desktop and phone boxes, the button in the empty result, pending state, and the placeholder "Título, o qué tenés ganas de ver". Reading a description closes the phone drawer.

## Tests

Tests first, one per rule:

- unit, MAM words: each form above; accents and case; an unknown name; a participant called like a word or a director ("Luna", "Lucas" and "George Lucas"); **for every form, the text for the model holds no participant name**; "que no vi" does not make the phrase a negation.
- unit, action: a title match never calls the parser or the model; titles that look like descriptions ("Drama", "Francia", "1917") stay title searches when a MAM movie matches and become filters when none does; no session is refused; the counter is shared with ¿Qué veo?; the model receives no participant name; over the limit the parser answers alone.
- unit: the same phrase gives the same movie filters from both actions (reuse `phrases.fixture.ts`).
- component: Enter calls the action, typing does not; the understood params replace the old ones.
- Existing ¿Qué veo? tests keep their assertions.

## Browser test

Built-in browser, local database: a title ("drive"), "1917", a phrase the parser reads, one with "que no vi" and "en mis servicios", one with a participant, one nobody understands, the button in the empty result, removing chips, phone width and drawer; ¿Qué veo? still searches. At most three phrases that need the real model.

## Docs

- BUSINESS_LOGIC: "The text box" becomes app-wide, with what MAM adds. ARCHITECTURE if it names the moved folder.
- DECISIONS: one box with the title first, and why the description needs Enter or a tap.

## CI time

A few unit tests, about 1 second. No dependency, integration test or job.

## Out of scope

Lists (PR 4), Ctrl+K (PR 3), Mi lista and participant pages, reading descriptions while typing.
