# Ctrl+K hint and command palette

## Goal

Members don't know Ctrl+K exists: the top bar shows only a magnifier icon, and the shortcut is mentioned only in its aria-label. Make the shortcut visible, and turn the movie search palette (PR #140) into a command palette. Opening it with nothing typed lists shortcuts (my MAM picks, the current IMDB LTA lote, every section, personal pages). Typing filters those, and also finds lists by name and movies as it does today.

## Decisions

From the user (16 Dec 2026):

- **Hint:** on `lg+` the top-bar magnifier becomes a pill: search icon, "Buscar…", and a `kbd` badge "Ctrl K" (or "⌘K" on Mac). Below `lg` it stays the 40 px icon button. No toast or tooltip.
- **Commands:** lists by name, Mi MAM + the LTA lote, all sections, personal shortcuts.
- **Empty query:** show the suggested commands right away. Typing filters them and adds results in groups.
- **Lists:** every list the `/lists` index shows (all statuses). OPEN lists get an "Abierta" tag.

Assumptions (the user can override them in review):

- **Groups and order** while typing: "Ir a" (commands), then "Listas", then "Películas". With nothing typed, only "Ir a" shows, with no "Escribí al menos 2 letras." message. Commands and lists match from 1 character. Movies still need 2 (rule unchanged).
- **Matching** for commands and lists happens on the client, ignoring case and accents, as a substring of the label or of extra keywords (for example "lote", "puntuar", "picks"). Movies stay server-side (`shouldFilter={false}` is kept; the client filters the other two groups itself).
- **Command list and Spanish labels:**
  - Mis picks del MAM → `/mam/my-list`. Shown only when the user has a `MamParticipant` (`getUserMamParticipant`).
  - Lote actual de IMDB LTA → `/imdb-lta/lote`. Shown only while the phase is `RATING_OPEN`. In other phases the "IMDB LTA" section entry covers it, because `/imdb-lta/lote` redirects away outside the rating phases.
  - Revisar (IMDB LTA) → `/imdb-lta/rate`
  - Mi Top del Año → `/year-tops/mi-top`
  - Mis predicciones (Oscalos) → `/oscars/predictions`
  - Sections, in nav order: Listas, Calendario, MAM, IMDB LTA, Top del Año, Oscalos, Sobre la app. The board entry follows `BOARD_ENABLED`, like the nav. Better: derive these from the same `navItems` array, which should move to a shared module.
  - Admin pages are not listed (out of scope).
- **Data:** one new read-only action, `getPaletteContextAction()`. It authenticates and returns `{ ok, lists: {id, name, status}[], hasMamParticipant, ltaRatingOpen }`. The palette calls it once on its first open per page load and keeps the result in state. A failure only hides lists and the conditional commands; the static commands always work. The club has tens of lists, so all of them fit in one payload; no paging.
- **Selecting** a command or list does `router.push(href)` and closes the palette. Ctrl/Cmd+Enter does the same on a command or list (only movies have a sheet and a page to choose between).
- **Placeholder** becomes "Buscá una película, lista o sección". The dialog title (sr-only) becomes "Buscar o ir a…". The aria-label on the top-bar button becomes "Buscar (Ctrl+K)". The footer becomes `Enter abre · ⌘/Ctrl+Enter abre la página de la película`.
- The keyboard shortcut and `MovieSearchProvider` stay as they are. The renames to `CommandPalette…` are cosmetic, so the file and export names are kept to keep the diff small.

## Rules touched

- BUSINESS_LOGIC "Búsqueda de películas": the movie results never carry IMDB LTA data. The palette context must not either: `ltaRatingOpen` is the phase only, with no scores, counts or batch contents.
- CLAUDE.md: authenticate inside every server action. Return `{ ok, error }` for expected failures.
- CLAUDE.md: React Compiler is on, so don't add `useMemo`/`useCallback`.
- The lists index shows every status (`getLists()` with no filter), so the palette does not widen access.

## Changes

1. **Shared nav items.** Move `navItems` / `aboutItem` from `src/components/shared/top-nav.tsx` into `src/lib/nav-items.ts` (label, href, icon optional), keeping the `BOARD_ENABLED` filter. `top-nav.tsx` imports them.
2. **Palette context action.** Add `src/lib/actions/movies/palette-context.ts` (or next to `search-movies.ts`): `getPaletteContextAction()`. It authenticates first and uses `getLists()`, `getUserMamParticipant(userId)` and `getImdbLtaPhase()`, selecting only id, name and status from lists. It returns `{ ok: true, ... }`, or `{ ok: false, error }` when it fails.
3. **Commands module.** Add `src/lib/palette-commands.ts`, pure and testable:
   - `buildCommands({ hasMamParticipant, ltaRatingOpen })` returns `{ id, label, href, keywords }[]` in the order above.
   - `matchesQuery(text, query)` matches ignoring accents and case; reuse `normalizeSearchQuery` from `movie-search.ts` if it fits.
   - `filterLists(lists, query)`.
4. **Palette UI** in `src/components/movie/movie-search-palette.tsx`:
   - Load the context on first open.
   - Render `CommandGroup`s "Ir a", "Listas" and "Películas". The list rows get an icon and the "Abierta" tag for `OPEN`.
   - With an empty query, only "Ir a". From 1 character, filtered commands and lists. From 2, movies too, with the existing debounce, loading and error states (shown inside the Películas group only).
   - Show the empty message only when all three groups are empty: "No encontramos nada." plus the existing "Buscamos solo entre las películas que ya están en la app." line.
   - Use cmdk `value`s with prefixes (`cmd:…`, `list:…`, `movie:…`) so Ctrl/Cmd+Enter and selection know the kind. Today `goToPage(Number(selected))` assumes a movie id.
   - New placeholder, title and footer copy.
5. **Top-bar pill** in `src/components/shared/top-nav.tsx`:
   - `lg:` shows a button with the search icon, "Buscar…" and a `<kbd>` of "Ctrl K" or "⌘K". Mac detection runs on the client after mount to avoid a hydration mismatch; render "Ctrl K" on the server and swap after mount.
   - Below `lg`, the current icon button.
   - The aria-label becomes "Buscar (Ctrl+K)".
   - Reuse the existing `isMac()` helper from the palette (export it, or move it to `src/lib/utils`).

## Tests

Tests first, one per rule:

- `palette context never includes IMDB LTA scores, counts or batch movies`: the shape test on `getPaletteContextAction`'s return keys (unit, with the API functions mocked).
- `palette context requires a session`: unauthenticated → `{ ok: false }`.
- `lote command appears only while ratings are open`: `buildCommands` for each phase flag.
- `Mis picks del MAM appears only for users with a MAM participant`.

Then:

- `matchesQuery` ignores accents and case ("calendario" matches "Calendario", "oscalos" matches "Oscalos", "lote" matches through keywords).
- Update `movie-search-palette.test.tsx`:
  - The empty query shows "Ir a" commands.
  - Typing 1 character filters commands and lists without calling `searchMoviesAction`.
  - Selecting a list pushes `/lists/[id]`.
  - The OPEN tag renders.
  - Ctrl+Enter on a movie still calls `getMoviePrimaryHrefAction`.
- Top nav: the pill and kbd render. No hydration warning (check in the browser).

No integration tests: there are no new queries, only existing API functions.

## Docs

- BUSINESS_LOGIC "Búsqueda de películas": rename the section to "Búsqueda y atajos (Ctrl+K)". Add the commands, when the conditional ones show, that lists cover all statuses, and the top-bar pill. State that the palette context carries the phase only.
- ARCHITECTURE: one line for `getPaletteContextAction` and `src/lib/palette-commands.ts` / `src/lib/nav-items.ts`.

## Out of scope

- Admin commands (IMDB LTA admin, Oscars admin, list management).
- Actions that change data from the palette (rate a movie, add a movie to a list).
- Searching MAM participants, year-top participants or users.
- Recent items or history.
- A first-visit toast or onboarding tip.
- Showing the hint on mobile.
