# Poster view transition, step 1: prototype on /mam

Part of #211 (step 1 only). Size: Large (about 9 files).

## Goal

Tapping a movie on `/mam` moves and grows its poster into the poster in the movie sheet. Closing plays it backwards. It is a prototype: if it feels slow or fragile, stop and say so with evidence instead of opening a PR.

## Findings that shape the design

Read from the installed code (Next 16.3.7, React 19.3, nuqs 2.10.1, Radix Dialog).

- **nuqs:** wrapping `setMovieId` in `startTransition` is not enough. nuqs also keeps its queued URL queries in a synchronous store, and a render caused by that store can apply the new id outside the transition. React also runs a transition started inside a `popstate` event synchronously, with no animation, and the back button is a `popstate`. `useDeferredValue(movieId)` avoids both: the deferred render is its own transition, whatever changed the URL.
- **Radix portal:** without an explicit `container`, the portal mounts its content in a second, synchronous pass, so the big poster would miss the transition. With `container={document.body}` and a dialog that is `open` when it first mounts, everything mounts in one commit.
- **Radix exit:** Radix keeps the content mounted for the CSS exit, so the poster would leave too late. For a sheet opened from a card, the host unmounts the sheet in the transition instead.
- **Poster file:** the sheet asks for `sizes` 88–110px and the card for 41vw/200px, so they can load different files and the change flashes. The sheet must ask for the card's `sizes`, so the browser reuses the file it already has. No extra download.

## Answers and assumptions

- The sheet fades while the poster moves; it does not slide. This applies only to a sheet opened from a MAM card. Every other way in (search, random pick, other grids, a direct URL) keeps today's slide.
- `MamMovieCard` is also used on `/mam/my-list`, `/mam/participant/*` and `/mam/special-mentions`, so they get the animation too. No other grid does.
- While the sheet is open, the tapped card's poster slot is empty, behind the overlay.
- Browsers without `document.startViewTransition` keep today's behaviour exactly.
- Reduced motion: the poster does not travel. Everything crossfades, and the sheet does not slide.
- Duration about 300 ms, with `--ease-drawer`.

## Rules touched

- No `useMemo`, `useCallback` or `React.memo`. No `motion` on `/mam`. No new dependency.
- Do not edit `src/app/(authed)/mam/page.tsx`, `src/app/layout.tsx`, the motion provider, `movie-sidebar.tsx`, or the title link, caption and `InfoPopover` parts of `mam-movie-card.tsx` (other sessions own them).
- `globals.css`: one clearly separate block at the end of the file; nothing else changes.
- "One movie detail component" (DECISIONS): the preview is a loading state, not a second detail component.

## Changes

1. **`src/components/movie/movie-sheet-context.tsx` (new).** A client provider that owns the URL param and the tapped card.
   - `const [movieId, setMovieId] = useQueryState('movie', movieParam)` and `const shownId = useDeferredValue(movieId)`.
   - `source` state: `{ cardId, movieId, title, posterUrl } | null`.
   - Exposes `movieId`, `shownId`, `setMovieId`, `source`, `setSource`.
   - Exports the shared view-transition name and a hook for cards that returns `'idle' | 'source' | 'away'`: `idle` when `source.cardId` is another card, `away` when it is this card and `shownId === source.movieId`, `source` otherwise.
   - The hook must work without a provider (returns `idle`), so existing card tests keep passing.
2. **`src/app/(authed)/layout.tsx`.** Wrap `{children}` and `<MovieSheetHost />` in the provider.
3. **`src/components/movie/movie-sheet-host.tsx`.**
   - Read state from the context. Drive what is rendered from `shownId`; the fetch may start from `movieId`.
   - In the click catcher, look for `closest('[data-poster-card]')` on the anchor. If there is one, it has a poster, and `document.startViewTransition` exists, call `setSource(...)` from its data attributes; otherwise `setSource(null)`. This is a normal update, so the card has its name before the deferred render. `useOpenMovieSheet` also clears the source.
   - `flight = source != null && source.movieId === shownId`.
   - In flight, before the data arrives, show a preview instead of the skeleton: real poster and title in the same layout as the compact `MovieHero`, skeleton for the rest. It must not shift when `MovieDetail` replaces it.
   - In flight, unmount the sheet as soon as `shownId` is null. Not in flight, keep today's "stay mounted to slide out" behaviour.
   - Save the loaded data with a plain update. A `startTransition` started a second transition that animated the poster twice and made closing wait. In flight, hold the answer until the opening animation is over (400 ms after the request, then any running transition), so it does not cancel it.
   - Closing keeps the `openedInApp` / `history.back()` logic.
4. **`src/components/movie/movie-sheet.tsx` and `src/components/ui/sheet.tsx`.** `SheetContent` gets an optional `container` prop passed to the portal. `MovieSheet` gets `flight`: passes `document.body` as container and turns off the slide classes.
   - Flight geometry is fixed, so the poster's landing place does not move: on phones the sheet is 92dvh tall; on desktop the panel is anchored from the left on `100vw`, so removing the scrollbar does not shift it.
   - The panel fades in with CSS. On close the host's `<ViewTransition exit="movie-sheet">` fades the sheet out.
5. **`src/components/movie/movie-hero.tsx`.** Compact poster only: optional `flight` prop (through `MovieDetail`) that wraps the poster image in `<ViewTransition name share="movie-poster" default="none">`, uses `POSTER_CARD_SIZES`, `loading="eager"` and `decoding="sync"`. The full page never gets the name.
6. **`src/components/mam-movie-card.tsx`.** Only the root element's data attributes (`data-poster-card` = `useId()`, title, poster URL) and the poster image: inside `<ViewTransition name={role === 'source' ? NAME : undefined} share="movie-poster" default="none">`, not rendered while `away`. Rank badge, seen button, links and caption do not change.
7. **`src/app/globals.css`.** One block at the end: group duration and easing for `.movie-poster`, `::view-transition { pointer-events: none }`, and a reduced-motion rule that stops the poster group from travelling.

## Tests

Tests first, next to the code, in jsdom:

- card hook: only the tapped card is `source` when the same movie is shown twice; it is `away` while its movie is open; it gets the poster back when the sheet closes.
- host: clicking a MAM card shows its title and poster before `getMovieSheetDataAction` answers; a movie link outside a card still shows the skeleton; without `document.startViewTransition` there is no flight.

## Browser test

Phone (375 px) and desktop width, against a production build on a free port, local database only:

- open and close with the X, Escape, tapping outside, the back button, and forward;
- the poster really pairs: read the running `::view-transition-group` animation and its start and end positions, both ways;
- reduced motion: no position animation;
- open and close several movies quickly, then check that every card has its poster and nothing is stuck;
- a tap during the animation is not lost;
- focus goes into the sheet and returns to the card link;
- a slow action answer; a movie opened from search and from "Probá tu suerte" (no flight);
- frame times during the animation, and script size on `/mam` before and after.

## Stop and report instead of opening a PR if

- the poster does not pair reliably both ways;
- a tap waits noticeably for a running animation (more than about 300 ms), or a card can lose its poster;
- frames drop visibly on a CPU slowed 4x.

## Docs

- `docs/ARCHITECTURE.md`: one line next to the movie detail shell on how a card hands its poster to the sheet.
- `docs/DECISIONS.md`: a short entry on `useDeferredValue` instead of wrapping the nuqs setter, and on fading instead of sliding.

## CI time

A few jsdom tests, well under a second. No dependency, build step or job.

## Out of scope

Steps 2 and 3 of #211 (other grids, tab crossfades), the full movie page, Safari and real-phone testing (left to the user).
