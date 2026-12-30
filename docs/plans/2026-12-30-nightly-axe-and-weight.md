# Nightly tests: accessibility and page weight

Part of #212 (layers 2 and 3). Size: Large (new dependency, more than 5 files).

## Goal

The nightly browser tests also fail when a page has a serious accessibility problem, downloads far more JavaScript than today, or asks for posters much bigger than it shows.

## Measured first (30 December 2026, `master` at 17a8e54, all 35 signed-in pages, phone and desktop)

- axe takes about 0.4 s per page: about 30 s more per night.
- Serious problems, two kinds: `label-content-name-mismatch` (the account menu button on every page, the desktop search button on every page, "Mandar a No vistas" on `/imdb-lta/rate`) and `color-contrast` (blue events in the desktop calendar, 4.08 instead of 4.5). No critical ones.
- Moderate and minor, not enforced: no `h1` on `/calendar`, `/home`, `/lists/new` and `/year-tops/admin`; a skipped heading level on `/oscars` and `/oscars/admin`; repeated image text on `/lists/1`.
- JavaScript per page, compressed: 543 to 707 KB. Two rounds gave the same number except on one page, where prefetching had not finished (543 and 608).
- Posters: above `w342`, never more than 1.35 times the device pixels shown.

## Decisions and assumptions

- **No Lighthouse.** The issue asks for sizes, not scores, and Playwright can read them from the browser. Lighthouse would add 20 MB of dependencies to every install and needs real images; the width asked against the width shown catches a wrong `sizes` without them.
- axe fails on `serious` and `critical` only, as the issue says. It runs in the smoke test, so a new page is covered on its own.
- One JavaScript limit for every page: 750 KB, about 6% over the heaviest one. One number to keep up instead of 35.
- A poster over `w342` may be at most 2 times the device pixels it is shown at. `w342` and smaller are always fine.

## Changes

1. `@axe-core/playwright` as a dev dependency (already added).
2. Fix the serious problems: `src/components/shared/nav-user.tsx`, `src/components/shared/top-nav.tsx`, `src/app/(authed)/imdb-lta/rate/_components/rating-page-client.tsx`, `src/app/(authed)/calendar/_components/event-color-class.ts`. The accessible name contains the visible text. Nothing changes on screen but the blue of the calendar events.
3. `tests/e2e/smoke.spec.ts`: after the page's own checks, run axe and fail with the rule, the element and the reason.
4. `tests/e2e/weight.spec.ts` (new): JavaScript and poster limits on the main pages (`/home`, `/mam`, `/mam/movie/1`, `/lists/1`, `/que-veo`, `/imdb-lta/rate`, `/imdb-lta/lote`, `/year-tops/top-10?year=2025`, `/miembro/emma`, `/calendar`, `/oscars`).
5. `docs/CONVENTIONS.md`, "Browser tests": both checks, and what to do when one fails.

## Tests

- Each check is seen failing once: before the fixes for axe, and with a lowered limit and a wrong `sizes` for the weight.
- The whole `pnpm test:e2e` run passes.

## Browser test

Built-in browser: the account menu, Ctrl+K and its button, the desktop calendar.

## CI time

The nightly job only. PR checks install one more package (3.4 MB) and are measured on the PR.

## Out of scope

The moderate problems above, sign-in pages, performance scores.
