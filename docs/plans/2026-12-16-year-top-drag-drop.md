# Top del Año: drag and drop in Mi Top

Size: **Large**. It changes server actions that write picks and adds two dependencies.

## Goal

In `/year-tops/mi-top`, members can drag movies instead of only tapping buttons:

- reorder Top 10 and Peores by dragging a row to a new spot;
- drag a movie from **Borrador** into Top 10, Mejor vista or Peores, dropping it at the spot they want;
- drag a pick between Top 10 and Peores (it moves), or into Mejor vista (it is copied);
- drag a pick back onto Borrador to take it off its list.

The arrow buttons, the X and the Top 10 / Mejor vista / Peores buttons stay. They are the keyboard and screen-reader way to do the same things, and the fallback on touch.

## Decisions

From the user (16 Dec 2026):

- **Full list refuses the drop.** Dropping onto Top 10 with 10 movies or Peores with 3 changes nothing. The list shows it can't take the movie while you hover over it, and the server refuses it too.
- **Picks can move between lists.** Top 10 → Peores and Peores → Top 10 *move* the movie: it leaves the first list and joins the second at the drop spot, in one save. Into Mejor vista it is *copied* (Top 10 and Mejor vista may share a movie). Mejor vista → Top 10 or Peores is also a copy.
- **Dropping a pick on Borrador removes it from its list and saves the movie in Borrador**, in one save (`movePickToDraft`; added after review, because a pick added from the search box was never a draft). The X buttons keep `removeYearTopPickAction`, which leaves drafts as they are.
- **Drag by a grip handle** (`GripVertical` icon at the left of each row), not the whole row, so swiping a row still scrolls the page on a phone and the buttons never start a drag.

Assumptions (the user can override):

- Drag and drop is only on while picks are editable (season `OPEN`). When `CLOSED`, no handles show and Borrador is not a drop target, because picks can't change.
- Dragging a Borrador movie onto the list it is already in moves it to the drop spot (a reorder), and isn't refused.
- Dragging a Borrador movie into Top 10 when it is in Peores (or the reverse) is refused, as with the buttons today. Only a drag that *starts in* the other pick list moves it.
- A drop on Mejor vista replaces the current one, as a new choice does today. No confirmation.
- The order changes on screen as soon as you drop (optimistic). If the save fails, the list goes back to how it was and a toast shows the server's error.
- A drop shows no success toast. The arrow and X buttons keep their current behaviour.
- The drop line between rows uses `bg-primary` (box yellow). A target that refuses the drop gets a dimmed state and no line.

## Rules touched

- BUSINESS_LOGIC "Year top submissions": Top 10 max 10, Peores 1–3, Mejor vista one movie that replaces, no movie in both Top 10 and Peores, Top 10 and Mejor vista may share. Picks change only while `OPEN` (`assertOpen`). One member's writes are serialized (`lockMember`). Rank lives in `YearTopPick.position`; rank 1 of Top 10 / Peores has `isTopPosition`.
- BUSINESS_LOGIC "Borrador": drafts are private. Removing a movie from a pick list leaves it in the draft.
- CLAUDE.md: authenticate inside every server action (`requireMember`, always the session user, never a user id from input). Expected failures return `{ ok, error }`, never throw. No `useMemo`/`useCallback`/`React.memo` (React Compiler).
- DECISIONS "Year-top picks stay hidden until an admin publishes": unchanged, nothing new is shown to anyone else.

## Changes

1. **Dependencies.** `pnpm add @atlaskit/pragmatic-drag-and-drop-hitbox@^3 @atlaskit/pragmatic-drag-and-drop-auto-scroll@^3`. Both have `@atlaskit/pragmatic-drag-and-drop@^4` as a peer, which is already installed. Check `pnpm knip` still passes.

2. **Validation** — `src/lib/validations/year-top.ts`: add `yearTopPlacePickInputSchema` = `{ year, movieId, pickType, position: int 1..10, from?: 'TOP_10' | 'WORST_3' | 'BEST_SEEN' }` and its type. `position` is ignored for `BEST_SEEN`.

3. **Server logic** — `src/lib/api/year-top-submission.ts`: add `placePick({ userId, userName, year, movieId, pickType, position, from })` in one transaction with `lockMember` + `assertOpen` + `ensureParticipant`, like `addPick`:
   - Clamp `position` to `1..(length of the target list after the insert)`.
   - **Already in the target list:** move it to `position` and `renumber` (reorder). `from` is irrelevant.
   - **`BEST_SEEN` target:** replace the current Mejor vista (copy; the source list is untouched).
   - **Move** (`from` is `TOP_10` and the target is `WORST_3`, or the reverse): check the target limit *before* any write. Delete the pick from `from`, `renumber` that list, insert into the target at `position`, `renumber` the target. If the movie isn't in `from`, refuse with "Esa película no está en tu lista".
   - **Otherwise** (from Borrador, or a copy from Mejor vista): same checks as `addPick` (already in list, Top 10 ↔ Peores conflict, limits 10/3), then insert at `position` and `renumber`.
   - Refactor `addPick` to share the checks with `placePick` instead of duplicating them. `addPick` keeps its current behaviour (append at the end) for the search box and the buttons.
   - Errors are `ListActionError` with Spanish messages, reusing the existing ones where they fit.

4. **Server action** — `src/lib/actions/year-tops/place-pick.ts`: `placeYearTopPickAction(input)`, shaped exactly like `add-pick.ts`: `requireMember`, parse with the schema, call `placePick` with the session user's id and name, `revalidatePath('/year-tops/mi-top')`, `toFailure(error, 'Error al mover la película')`. A drop on Borrador uses a second new action, `moveYearTopPickToDraftAction` (`src/lib/actions/year-tops/move-pick-to-draft.ts`, calling `movePickToDraft`), which removes the pick and saves the movie as a draft in one transaction (decided after the first review).

5. **Client** — `src/components/year-tops/my-top-editor.tsx` (split it into small files under `src/components/year-tops/` if it gets past ~400 lines, e.g. `pick-row.tsx`, `use-pick-dnd.ts`):
   - `useOptimistic` over `{ top10, worst3, bestSeen }`. On drop, inside `startTransition`: apply the new state optimistically, await the action, and on `!ok` `toast.error(result.error)`. Then `router.refresh()`. The optimistic state falls back to the server data when the transition ends.
   - Each Top 10 / Peores row, the Mejor vista card and each Borrador row are a `draggable` with `dragHandle` set to a grip button (`GripVertical`, `aria-hidden` icon, `title="Arrastrar"`, `cursor-grab`). Drag data: `{ kind: 'year-top-movie', movieId, from: 'DRAFT' | 'TOP_10' | 'WORST_3' | 'BEST_SEEN' }`.
   - Top 10 and Peores rows are `dropTargetForElements` with `attachClosestEdge` (top/bottom) for the drop line. Each section (Top 10, Mejor vista, Peores, Borrador) is a drop target too, so an empty list or the area around rows accepts a drop (at the end).
   - `canDrop` mirrors the server rules on the client to show refusal while hovering: a full target (unless it's a reorder within the same list, or the movie is already in it), Top 10 ↔ Peores from Borrador when the movie is in the other list, and Borrador only accepting picks (not drafts). The server stays the authority.
   - One `monitorForElements` in the editor turns a drop into `placeYearTopPickAction` (with `position` from the row index and closest edge) or `moveYearTopPickToDraftAction` (drop on Borrador).
   - `autoScrollForElements` on the window, so dragging from Borrador down to Peores scrolls.
   - While a row is dragged it is dimmed (`opacity-50`). The drop line is a 2px `bg-primary` bar at the closest edge. A refusing section gets `opacity-60`. Respect `prefers-reduced-motion`: no animation on the line.
   - Handles render only when `picksEditable`. Keep every existing button as it is.
   - Clean up every `draggable` / `dropTargetForElements` / monitor in the `useEffect` return (`combine(...)`), as `board-grid.tsx` does.

## Tests

**Tests first** (they touch pick rules). Integration tests in `src/lib/api/year-top-submission.integration.test.ts`, new `describe('placePick')`, written and run red before step 3:

- `inserts a draft movie at the drop position and renumbers, rank 1 scores double`
- `reorders a movie already in the list to the drop position`
- `clamps a position past the end to the last place`
- `moves a pick from Top 10 to Peores in one save and renumbers both lists`
- `moves a pick from Peores to Top 10`
- `refuses a drop on a full Top 10 or Peores, also for a move, and changes nothing`
- `refuses a Borrador movie in Top 10 when it is in Peores, and the reverse`
- `copies a pick into Mejor vista, replacing the old one and keeping the source`
- `refuses when the season is not OPEN`

Unit tests in `src/lib/actions/year-tops/year-top-actions.test.ts`, extending the "member pick actions" block:

- `placeYearTopPickAction refuses anonymous users`
- `placeYearTopPickAction acts on the session user, never an id from the input`
- `placeYearTopPickAction validates position and returns { ok: false, error } on rule errors`

No component tests (the repo has none for this editor). Check by hand in the running app: reorder, Borrador → each list, Top 10 ↔ Peores, a full list refusing, a drop on Borrador, and a failed save rolling back.

## Docs

- `docs/BUSINESS_LOGIC.md`, "Year top submissions": one paragraph on drag and drop. Picks reorder by drag, Top 10 ↔ Peores moves, into or out of Mejor vista copies, a drop on Borrador removes the pick, a full list refuses, and buttons do the same as drags.
- `docs/DECISIONS.md`: a short entry, "Mi Top drag and drop is an extra, the buttons stay", covering the grip handle and the rejected options (pushing the last pick out of a full list, whole-row drag).

## Out of scope

- Reordering Borrador (it stays unranked).
- Drag and drop anywhere else (lists, IMDB LTA, board).
- Making the arrow and X buttons optimistic.
- Keyboard drag and drop. The buttons cover keyboard use.
- Any change to publish, points or visibility.
