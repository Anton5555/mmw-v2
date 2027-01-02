# Mark several movies as seen at once

## Goal

On the movie grids (lists, MAM and Top del Año), a member can turn on a selection mode, pick several movies, and mark them all as seen in one go instead of tapping the eye on each card.

## Answers and assumptions

Answered by the user:

- Top del Año cards get both the eye button and the selector, like MAM and lists. This changes the written rule that year-top cards have no seen control.
- The selector only marks. Unmarking stays one movie at a time, so a slip cannot remove many marks.
- There is a "select all" for the unseen movies loaded on screen.
- Every MAM grid gets it: main grid, Menciones especiales, participant pages, Mi lista.

Assumptions:

- Selection does not carry over to another page or filter. Only loaded, unseen movies count as selected.
- Lists get it whatever their status (open, closed, published).
- After saving, the mode closes and a toast says how many were marked. On an error, the mode and the selection stay so the member can retry.
- Copy: "Seleccionar", "Cancelar", "Seleccionar todas", "1 seleccionada" / "N seleccionadas", "Marcar como vistas", "Marcaste N películas como vistas" (singular: "Marcaste 1 película como vista").

## Rules touched

- BUSINESS_LOGIC "Vistas": marks are private, `MovieSeen` is unique per user and movie, and IMDB LTA and MAM picks are never touched. The line about year-top cards changes.
- CLAUDE.md: `requireUser()` inside the action, `serverAction` + `AppError`, `runAction` on the client, no `useMemo`/`useCallback`/`memo`.
- The member's seen ids are read outside any shared cached query and never become part of one.

## Changes

1. **Server action**, `src/lib/actions/movies/mark-movies-seen.ts`: `markMoviesSeenAction({ movieIds })`. `requireUser()`; Zod array of positive INT4 ints, min 1, max 1000; dedupe; one `prisma.movieSeen.createMany({ data, skipDuplicates: true })` with the session user's id; `P2003` becomes an `AppError` in Spanish; `updateTag('seen:<userId>')`. There is no `userId` or `seen` in the input.
2. **Stale eye fix**, `src/components/movie/use-seen-mark.ts`: today `{ base: true, value: false }` survives an unmark. If the server value later goes back to `true` (which a bulk mark does), the old local value matches its base again and the eye shows the movie as unseen. Drop the local value as soon as the server value changes, adjusting state during render (no effect).
3. **Selection component**, `src/components/movie/seen-selection.tsx` (client):
   - `SeenSelectionProvider` takes `movies: { id, seen }[]` and holds `selecting` and the picked ids. The effective selection is derived: picked ids that are loaded and unseen.
   - `SeenSelectionButton`: "Seleccionar" / "Cancelar"; disabled when nothing loaded is unseen.
   - `SelectableCard` wraps a card. While selecting, the card content is `inert` and a real `<button aria-pressed>` named after the movie covers it, so no link, movie sheet, popover or eye fires. Picked: primary ring and check. Already seen: dimmed, no button, and its seen state stays readable to a screen reader. When not selecting it must not change the card's layout or remount it (the poster flight depends on the card's `useId`).
   - Bottom bar: count (`aria-live="polite"`), "Seleccionar todas", "Marcar como vistas" (disabled at 0 and while saving), "Cancelar". Rendered through a portal to `document.body`, because a transformed ancestor (the year-top wrapper animates scale) would break `position: fixed`. It sits above the mobile tab bar below `lg`, including the safe area, and under dialogs and sheets. Touch targets are at least 40 px. The grid gets bottom room so the bar never hides the last row.
   - Escape leaves the mode. Leaving returns focus to the "Seleccionar" button.
4. **MAM grids**: `mam-movie-grid.tsx`, `special-mentions-grid.tsx`, `participant/[slug]/page.tsx`, `my-list/page.tsx`. Wrap each results row and grid in the provider, put the button at the right of the results row (next to the random pick on the main grid) and wrap each card.
5. **Lists**: `movie-grid.tsx` and `ui/focus-cards.tsx`. The provider receives all movies loaded so far, load-more included. While selecting, hover dimming is off and the footer ("Agregada por", "Quitar") is inert too.
   - With "Ocultar las que vi" on, movies marked after load-more stay in client state, so `skip: movies.length` would jump over movies. Show only the movies not in `seenIds` when `hideSeen` is on. "Load more" sends the ids already loaded, with no `skip`, and the server excludes them (changed during review: a client-computed `skip` goes stale while a save is running).
6. **Top del Año**: `year-top-movie-grid.tsx` reads `getSeenMovieIds(session.user.id)` beside the query; `year-top-movie-card.tsx` takes `seen` and renders `SeenCheckButton`; then the same provider, button and wrapper.
7. **Docs** (below).

## Tests

Tests first (rules), `mark-movies-seen.test.ts`:

- rejects a signed-out caller, and writes nothing;
- rejects an empty list, more than 1000 ids, and invalid ids;
- marks only for the session user, even if the input carries another `userId`;
- is idempotent (`skipDuplicates`) and dedupes ids;
- reports an unknown movie in Spanish and does not refresh the tag;
- does not touch IMDB LTA tables.

Then `seen-selection.test.tsx`: picking and saving sends only the picked ids; a seen movie cannot be picked; "Seleccionar todas" picks only the unseen ones; an error keeps the selection; Escape leaves the mode. One test for the stale eye (seen, unmarked, then seen again from the server). One for a list "load more" that runs during a mark with `hideSeen`.

## Browser test

Local database only.

- MAM: select three, mark, see the eyes and the progress change, reload.
- MAM with "Ocultar las que vi" on: marked movies leave the grid.
- A list: select across a load-more; then open a movie sheet to check that normal taps still work.
- Top del Año: single eye, then select all.
- Already seen movies cannot be picked; Escape and Cancelar leave the mode; keyboard only.
- Phone width: the bar clears the tab bar and the last row.
- Remove only the marks the test added.

## Docs

- `BUSINESS_LOGIC.md` "Vistas": year-top cards have the eye; the selection mode, where it is, and that it only marks.
- `DECISIONS.md` "Seen marks are private": why bulk is mark-only, and why year-top cards now have the control.

## CI time

Two small unit test files and a few cases in existing ones, about a second in the unit job. No new e2e spec, dependency or build step.

## Out of scope

- Unmarking in bulk, or an undo.
- "Ocultar las que vi" or a progress bar on Top del Año.
- Any seen control on IMDB LTA screens, Oscalos, ¿Qué veo? or profiles.
- Selecting movies that are not loaded.
