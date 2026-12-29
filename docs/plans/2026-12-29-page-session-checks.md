# Every signed-in page checks the session itself

## Goal

Each page under `src/app/(authed)` checks the session before it reads any data, as server actions and route handlers already do.

## Answers and assumptions

- The owner asked for this as its own PR, before step 2 of issue #206.
- Nothing changes for a signed-in member. Without a valid session, the redirect is the same as today (`/api/auth/clear-session`).
- `/about` has only static text and stays as it is.
- Pages that already redirect without a session keep their code.

## Rules touched

- CLAUDE.md: "Authenticate inside every server action and route handler. `src/proxy.ts` only checks that a session cookie exists." Pages now follow the same rule.

## Changes

1. New `src/lib/require-session.ts`: `requireSession()` returns `getCurrentSession()`'s session, or redirects to `/api/auth/clear-session`.
2. It is awaited first, before any data read, in: `/home`, `/calendar`, `/lists`, `/lists/[id]`, `/lists/movie/[movieId]`, `/mam`, `/mam/special-mentions`, `/mam/participant/[slug]`, `/mam/movie/[movieId]`, `/imdb-lta/movie/[movieId]`, `/year-tops`, `/year-tops/[type]`, `/year-tops/movie/[movieId]`. A page with several Suspense boundaries awaits it inside each one that reads data.
3. `/home` gets one Suspense boundary around its content, with the carousel skeleton, so the check does not block navigation.

## Tests

Tests first:

- `src/lib/require-session.test.ts`: no session redirects to `/api/auth/clear-session`; a session is returned.
- `src/app/(authed)/session-check.guard.test.ts`: every component that reads data in a `page.tsx` under `(authed)` checks the session first, except an explicit list (`/about`).

## Browser test

Local production build: signed-in routes with and without a session, then a quick pass as a member in the built-in browser.

## Docs

`docs/ARCHITECTURE.md` (request path) and `docs/CONVENTIONS.md` (Auth): each page checks the session itself.

## CI time

Two tests without jsdom: under a second.

## Out of scope

The nav bar (step 2 of #206), the proxy, server actions and route handlers.
