# Page skeletons instead of the full-screen spinner

## Goal

While a page loads, members see its shape (and its title, where the title never changes) instead of a full-screen spinner, and nothing jumps when the content arrives. Step 1 of issue #206. Step 2 (nav bar in the static shell) is a separate PR.

## Answers and assumptions

- `(authed)/layout.tsx` keeps its own full-screen spinner until the session resolves. That is step 2, so on a full load the spinner still comes first, for less time. The gain in this PR is on navigation inside the app and in the part of a full load after the session check.
- Static titles go outside Suspense only on pages any signed-in member can always open: `/mam`, `/que-veo`, `/lists`, `/mam/my-list`, `/miembros`, `/oscars/archivo`.
- No title text in the skeleton of any page that redirects by role or phase (every IMDB LTA page, all admin pages, `/lists/new`) or whose title depends on data (Oscalos, Top del Año, participant, member). Those get grey bars, so prefetching or opening one reveals nothing.
- The IMDB LTA skeletons never draw a tab count that hints at the phase or role: one plain bar the height of the tab row.
- The one visible text is the existing "Cargando…", now for screen readers only.

## Rules touched

- Authentication and role checks stay where they are, inside the async content component, before any data is read or rendered. No `redirect`, `notFound` or role comparison is changed or reordered.
- DECISIONS "Session reads that block prerender go through Suspense": still true, only the fallback changes.
- IMDB LTA ranking and recap stay hidden until `RATING_CLOSED`; Estadísticas shows only personal stats.
- DECISIONS "Film stock look": skeletons use the semantic tokens and the existing `Skeleton` (its shimmer already stops under `prefers-reduced-motion`).
- React Compiler is on: no manual memoization.

## Decision issues

None.

## Changes

1. `src/components/mam-skeleton-grid.tsx`: cards match the real ones (2:3 poster plus caption, `rounded-sm bg-card ring-1 ring-border`) instead of a fixed 300 px block, with optional `count` and `className`, and the grid gaps of `MamMovieGrid` by default. It is also the fallback on special mentions and `/year-tops/[type]`, which use the same cards.
2. New `src/components/shared/page-skeletons.tsx` (server components, no `'use client'`), built from `Skeleton` and `MamSkeletonGrid`:
   - `LoadingStatus`: `role="status"` with a visually hidden "Cargando…" and its visual children `aria-hidden`. One per page-level boundary, never nested.
   - `PageSkeleton`: `LoadingStatus` plus the page's container classes (passed in, copied from the page), optional tab bar, optional title and subtitle bars, then children. Fills at least the screen height.
   - `RowsSkeleton`: a stack of bordered rows, with count and row height, and an optional poster thumb.
   - `DetailSkeleton`: an optional avatar/title block, then large panels.
   Only the props that a page really uses. No skeleton per page.
3. Member pages with a static title, outer container and title outside Suspense:
   - `/mam`: title and description static. Three boundaries: seen progress (fixed height), section nav (fixed height), and filters + switch + grid. The page keeps `getMamParticipants`, which is cached, in both places that need it. `suspenseKey` and the inner grid boundary stay.
   - `/que-veo`: title static. The description (with an inline bar where the country goes), the "Elegí por mí" button and the grid are one boundary. Keep the diff small: PR #217 also edits this file.
   - `/lists`: title and description static. The admin-only "Crear lista" button gets its own boundary with an empty fallback, so members see no trace of it. Grid of 16:10 cards.
   - `/mam/my-list`, `/miembros`, `/oscars/archivo`: title static, then grid or rows.
4. IMDB LTA: `/imdb-lta`, `lote`, `rate`, `stats`, `ranking`, `resumen`, `trivia`, `admin`, `admin/trivia`: swap the fallback for a shared shape with the page's own container. In `ranking/page.tsx` change only the import and the fallback (PR #217).
5. The rest: `/lists/new`, `/mam/participant/[slug]`, `/miembro/[slug]`, `/oscars`, `/oscars/admin`, `/oscars/archivo/[year]`, `/oscars/predictions`, `/oscars/results`, `/year-tops`, `/year-tops/admin`, `/year-tops/mi-top`: swap the fallback the same way.

Not touched: `src/app/layout.tsx`, `src/app/(authed)/layout.tsx`, `motion-provider.tsx`, the film slate files. `LoadingSpinner` stays because the layout uses it.

## Tests

- `src/components/shared/page-skeletons.test.tsx`: the skeleton has one `status` with "Cargando…", and its shapes are hidden from assistive technology.
- `src/app/page-skeletons.guard.test.ts` (reads files, like `server-actions.guard.test.ts`; written first and seen failing): no `page.tsx` under `src/app/(authed)` imports `LoadingSpinner`.

## Browser test

Local production build on a free port (not 3000), local Postgres on 5433 (already running, left running), as a member and as an admin. Read-only: nothing is submitted.

- Phone width (375 px): layout shift on a full load and on in-app navigation for `/mam`, `/que-veo`, `/lists`, `/imdb-lta` and the pages the current phase allows, `/miembros`, a member profile, `/year-tops`, `/oscars`.
- Skeleton against final layout, phone and desktop.
- As a member: every admin page and, if the local phase is not `RATING_CLOSED`, `/imdb-lta/ranking` and `/resumen` still redirect, and the HTML received has no title or content of theirs.
- Filters, "Ocultar las que vi", "Elegí por mí" and "Mostrar las que ya vi" still work.
- Reduced motion: no shimmer.

## Docs

`docs/CONVENTIONS.md`: page-level Suspense fallbacks use the shared skeletons, and pages gated by role or phase show no title in theirs.

## CI time

Two small test files, one of them without jsdom: under a second.

## Out of scope

The nav bar in the static shell (step 2), the calendar and home skeletons, and any change to checks, queries or caching.
