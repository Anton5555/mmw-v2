# Open the IMDB LTA tab without a redirect

## Goal

Tapping the IMDB LTA tab shows the current phase's page after one trip to the server instead of two or three.

## Measurements

Production build, seeded data, 600 ms of latency, tap on the tab from `/mam`, median of 3 rounds, in ms from the tap to the page's content. Both columns were measured on the same day with the same script, on the same base commit.

| Phase | Device | Before | After |
| --- | --- | --- | --- |
| `RATING_OPEN` (lote) | phone | 1925 | 659 |
| `RATING_OPEN` (lote) | desktop | 1932 | 673 |
| `RATING_CLOSED` (ranking) | phone | 1299 | 658 |
| `RATING_CLOSED` (ranking) | desktop | 1297 | 651 |

The slowest first tap with a cold browser cache (phone, `RATING_OPEN`) went from 2463 to 1286.

Before, the trips ran one after another: `/imdb-lta` (answers with the redirect), then `/imdb-lta/lote` or `/ranking`, then, for the lote, the JavaScript of the voting deck. Without the redirect there is one data trip, and the deck's JavaScript loads at the same time.

## Options

- **A. `/imdb-lta` renders the page of the current phase (recommended).** After the tap the address stays `/imdb-lta`. `/imdb-lta/lote` and `/imdb-lta/ranking` keep working, so tabs, Telegram buttons and saved links do not change. The phase is read on every request, so it cannot be stale.
- **B. Nav links point at the current phase's page.** The nav is prerendered and stays mounted, so it would need a cached phase, and an app left open across a phase change would keep the old link. That breaks the rule that a phase change never leaves a wrong link. Not prototyped.

## Answers and assumptions

- The user approved option A on 2026-12-30 (the address after the tap changes). The browser test uses the built-in browser.
- Assumption: the skeleton of `/imdb-lta` gets the plain tab bar shape the lote and ranking skeletons have. It still shows no title, tab count or phase.

## Rules touched

- Scores, counts and rankings stay hidden until `RATING_CLOSED`. `listOfficialRanking` does not check the phase itself, so the ranking is only rendered, and its data only read, in the `RATING_CLOSED` branch.
- `await requireSession()` comes before any data read, in each of the three pages.
- A phase change never leaves a wrong page. Every action that revalidates `/imdb-lta/lote` already revalidates `/imdb-lta`.
- Nothing changes in the layout or the nav.

## Changes

1. Move the body of `lote/page.tsx` to `_components/lote-content.tsx` and the body of `ranking/page.tsx` to `_components/ranking-content.tsx`. They take the session's user and the phase as props. The pages keep their own session check, phase redirects and skeleton.
2. `imdb-lta/page.tsx`: render the lote in `RATING_OPEN` and the ranking in `RATING_CLOSED` instead of redirecting. The "Lote actual" or "Ranking" tab is marked as current.
3. The three pages use `requireSession()`. `lote` redirects to `/sign-in` by hand today.
4. A client store of the lote votes cast in this browser session (`lote/_components/batch-votes.ts`), from which the deck derives its cards and counts. `cacheComponents` keeps `/imdb-lta` and `/imdb-lta/lote` mounted at once, and each deck copied its props into state, so a movie voted at one address was offered again at the other and a second vote overwrote the score.

## Tests

Tests first, in `tests/e2e/imdb-lta.spec.ts` (nightly, so nothing is added to the PR's CI):

- During the season, the IMDB LTA tab opens the lote at `/imdb-lta`, with its tab current, and the response holds no group average or count.
- Once ratings close, the IMDB LTA tab opens the ranking at `/imdb-lta`.
- `tests/e2e/pages.ts`: `/imdb-lta` no longer ends at `/imdb-lta/lote`.

Then `pnpm test:e2e imdb-lta smoke`, and the same measurement again.

## Browser test

The tab from `/mam` on phone and desktop, the section tabs, back and forward, and a phase change as an admin on the local database. No votes are submitted: they can post to Telegram.

## Docs

- BUSINESS_LOGIC, IMDB LTA: what `/imdb-lta` shows in each phase. The current paragraph (nomination builder in every phase) is out of date.
- DECISIONS: why `/imdb-lta` renders instead of redirecting, and why B was rejected.

## Out of scope

Partial Prefetching (#213), the other tabs, and the redirects between the other IMDB LTA pages.
