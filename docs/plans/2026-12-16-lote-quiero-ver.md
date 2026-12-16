# Quiero ver on the lote deck

## Goal

On the open-batch deck (`/imdb-lta/lote`), add a **Quiero ver** button next to **No la vi**. One click marks the movie as not seen *and* pins it to Quiero ver, so it lands straight on Revisar → Quiero ver without the user having to go to No vistas and pin it there.

## Decisions

- Quiero ver stays a pin on a skip (`ImdbLtaSkip.pinnedAt`); no new table. The button creates the skip with `pinnedAt` set, in one write.
- It sends the same Telegram "Quiero ver" ping as pinning from Revisar (`notifyWantToWatch`, once per claim key, via `after()`).
- Deck behaviour mirrors No la vi: the card flings down, the deck advances, a spinner shows on the button while pending, and a toast confirms: **"Agregada a Quiero ver"** / description **"Queda en Tus puntajes → Quiero ver."**. On failure the card comes back, same as No la vi.
- Icon: `Bookmark` (lucide). Keyboard shortcut: **Q**, next to the existing **N** for No la vi.
- Disabled under the same conditions as No la vi (`!isRatingOpen || busy`).
- If the user already has a skip for that movie (can't normally happen on the deck, since skipped movies are filtered out), the upsert just sets `pinnedAt`.

## Rules touched

- DECISIONS "Quiero ver is a pin on a skip": respected; scoring still deletes the skip and the pin.
- BUSINESS_LOGIC Revisar filters: a pinned skip is on Quiero ver, not No vistas. Lote participation counts a skip as "done" for the movie, so Quiero ver counts too (same as No la vi).
- BUSINESS_LOGIC Telegram: Quiero ver posts once per claim key. No new message type.
- CLAUDE.md: authenticate inside the server action.

## Changes

1. `src/lib/api/imdb-lta.ts`
   - Extract the guards from `markNotSeen` (rating phase open, batch not locked, movie is a candidate) into a private helper `assertCanSkip(movieId)`; `markNotSeen` uses it, behaviour unchanged.
   - Add `markWantToWatch(userId, movieId)`: same guards, then `rereadOnUniqueRace` upsert of `ImdbLtaSkip` with `create: { userId, movieId, pinnedAt: now }`, `update: { pinnedAt: now }`. Returns `{ movieId, skipped: true, wantToWatch: true }`.
2. `src/lib/validations/imdb-lta.ts`: reuse the existing movie-id schema used by `markNotSeenAction` (or add `markWantToWatchSchema = z.object({ movieId })` if none fits).
3. `src/lib/actions/imdb-lta/mark-want-to-watch.ts` (new): `markWantToWatchAction(movieId)`, shaped like `markNotSeenAction` (same auth and error handling), plus the `after(() => notifyWantToWatch(...).catch(...))` block copied from `setWantToWatchAction`. Revalidates `/imdb-lta`, `/imdb-lta/lote`, `/imdb-lta/rate`.
4. `src/app/(authed)/imdb-lta/lote/_components/batch-deck-client.tsx`
   - `handleWantToWatch` next to `handleNotSeen`, using a distinct pending marker (e.g. `setPendingScore(-2)`) so only the clicked button spins.
   - `DeckCard` gets an `onWantToWatch` prop; the button sits beside No la vi in the same `flex gap-2` row (`variant="outline"`, `flex-1`), Pasar stays last.
   - Keyboard: `q` calls `handleWantToWatch`. Update any visible shortcut hint on the deck if one lists N.

## Tests

- `src/lib/api/imdb-lta.integration.test.ts` (or the file where `markNotSeen` is tested): `markWantToWatch` creates a skip with `pinnedAt` set; the movie then matches `want_to_watch` and not `not_seen`; it rejects a locked movie and a closed rating phase, like `markNotSeen`.
- `batch-deck-client.test.tsx`: clicking **Quiero ver** calls `markWantToWatchAction` with the movie id and advances; a rejected action restores the card (mirror the existing No la vi failure test).

## Docs

- BUSINESS_LOGIC, Revisar filters: after the "No la vi on the lote deck creates the skip" line, add that **Quiero ver** on the lote deck creates the skip already pinned, and sends the Quiero ver ping.
- ARCHITECTURE line on `ImdbLtaSkip`: mention the lote button as a second way to set `pinnedAt`.

## Out of scope

- A Quiero ver button on Revisar's Por votar cards (Revisar keeps No la vi → pin).
- Any change to Listas (`MovieList`) — Quiero ver is not a list.
- Undo from the toast.
