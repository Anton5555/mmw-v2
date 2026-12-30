# Poster animation, step 2: ¿Qué veo?, lists and Top del Año

Part of #211 (step 2). Size: Large (about 12 files). Follows `2026-12-29-poster-view-transition.md`, which explains the mechanism.

## Goal

Tapping a movie on `/que-veo`, `/lists/[id]` and `/year-tops/[type]` moves its poster into the sheet, and closing plays it backwards, as on MAM. The user tried the MAM animation on a phone and it feels right, so nothing about how it looks or how long it takes changes.

## What differs between the cards

- **Top del Año** (`src/components/year-top-movie-card.tsx`): same shape as the MAM card.
- **¿Qué veo?** (`que-veo-card.tsx`): a `<button>` that calls `useOpenMovieSheet`, not a link, so the sheet host's click listener never sees it.
- **Lists** (`src/components/ui/focus-cards.tsx`, used only by `movie-grid.tsx`): its poster asks for its own `sizes`. The sheet always asks for `POSTER_CARD_SIZES`, so it could load another file and flash when it lands. Its corners are `rounded-xl`; the others are `rounded-sm`.

## Changes

1. **One copy of the card side**, taken out of `mam-movie-card.tsx` into `src/components/movie/`: the root's `data-poster-*` attributes, the `data-poster-flight` mark on the poster box, and the `<ViewTransition>` around the image, absent while the poster is away. `MamMovieCard` uses it with no change in behaviour.
2. **`src/components/movie/movie-sheet-host.tsx`**: the code that turns a tapped card into a `source` becomes one function, used by the click listener and by a card that opens with a button.
3. **`que-veo-card.tsx`**: opens with the flight. Prefer keeping the button; a link to the movie page is fine only if nothing else changes for the member. "Probá tu suerte", Ctrl+K and the admin panel keep the slide.
4. **`year-top-movie-card.tsx`** and **`focus-cards.tsx`**: use the shared piece.
5. **`sizes`**: the sheet's flying poster asks for what the tapped card asked for, in the preview and after the data arrives, so no second file is downloaded.
6. **Docs**: `ARCHITECTURE.md` (the "A MAM card hands its poster" line) and `DECISIONS.md` if its entry says only MAM.

## Rules touched

- No `useMemo`, `useCallback` or `memo`; no new dependency.
- Seen button, hover effects, captions, list footers ("Agregada por", "Quitar") and focus do not change.
- A member who hides seen movies can mark one "La vi" in the sheet, and its card is gone on closing: the sheet just fades.
- The same movie can be in two sections of `/que-veo`: only the tapped card flies.
- Browsers without `document.startViewTransition` keep the slide; reduced motion keeps the poster still.

## Tests

- jsdom, tests first: each card gives its poster up while its movie is open and gets it back; the ¿Qué veo? button starts a flight; without `startViewTransition` it does not; the sheet's poster uses the card's `sizes`; "Probá tu suerte" is no flight.
- Playwright: `tests/e2e/movie-sheet.spec.ts` runs its closing cases on the three new pages too, without multiplying them needlessly.

## Browser test

Built-in browser, local database, phone and desktop: open and close on each page (X, Escape, back), where the poster starts and lands both ways, several movies quickly, a movie marked seen while seen ones are hidden, "Probá tu suerte" and Ctrl+K without a flight. MAM again.

## CI time

A few jsdom tests. Playwright runs only at night.

## Out of scope

Step 3 (crossfade between tabs), `/home`, IMDB LTA, the member profile, Oscalos.
