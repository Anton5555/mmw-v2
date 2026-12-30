# Nightly browser tests, part 1: main flows

Part of #212 (layer 1). Layers 2 (axe) and 3 (page weight) are separate PRs.

## Goal

A few tests open the real app in Chromium, at phone and desktop size, every night and on demand. They catch what unit tests cannot see: a wrong poster URL, a page that crashes, a sheet that does not close, club data sent to someone who is not signed in.

## Answers and assumptions

- Three PRs: this one, then axe, then page weight.
- A failed night opens or updates one GitHub issue, titled "Falló la prueba nocturna del navegador". It is matched by title **and** by author (`github-actions`), because anyone can open an issue here.
- The app code does not change. If a test finds a bug in the app, it is reported, not fixed here.
- Nightly time: 08:17 UTC (05:17 in Argentina).
- One worker, so tests never race for the same rows. One retry in CI, none locally.

## Rules touched

- Group scores stay hidden until `RATING_CLOSED` (BUSINESS_LOGIC, IMDB LTA).
- Every signed-in page checks the session itself (CONVENTIONS, Auth).
- `/home` order of the "now" card (BUSINESS_LOGIC, Home).
- Tests use embedded Postgres; only a local database with "test" in its name is accepted.
- A PR run stays under 90 s.

## Safety

One preload file (`NODE_OPTIONS=--import`) goes into every Node process we start (migrations, seed, build, servers). It:

1. Hides `.env*` files, so Next and dotenv find none. The environment is built from `tests/env.ts` plus a short list of system variables (`PATH`, temp folder...), never the whole shell.
2. Refuses every connection except to the throwaway Postgres and our own servers, and writes each refused host to a log. Loopback is allowed by port, so the shared Postgres (5433) and anything on 9000 (dummy storage) or 54321 (dummy Supabase) are out of reach too.
3. Moves the clock to a chosen date (it keeps running).

The run fails if the log has any host other than the expected `api.themoviedb.org`. With dummy keys alone, Telegram, Discord and Resend would still get real requests with a bad key; this way they get none. Sentry has no DSN.

In the browser, a fixture answers `image.tmdb.org` and the flag images with tiny local ones, blocks service workers, and refuses and records any other outside host.

The build's font download is done by Turbopack, outside Node, as in CI today.

## Changes

1. **Dependency:** `@playwright/test` 1.66 (dev). It has no install script, so `pnpm install` downloads no browser. Script `test:e2e`.
2. **Throwaway Postgres:** move the start/stop code of `tests/integration/global-setup.ts` to `tests/integration/postgres.ts` and use it from both places. No change for the integration tests.
3. **Runner, `tests/e2e/run.ts`** (`tsx`): picks free ports, starts Postgres, migrates, creates and seeds two databases, builds, starts two servers, runs `playwright test` with any extra arguments, checks the refused hosts, and stops only what it started (also on Ctrl+C or a failure). Independent steps run at the same time. If the browser is missing it says which command installs it.
4. **Two servers from one build**, because `/home` depends on club-wide data:

   | | Season | Year end |
   | --- | --- | --- |
   | Date | 15 Dec 2026, noon in Argentina | 30 Dec 2026, noon in Argentina |
   | IMDB LTA | `RATING_OPEN`, open lote | `RATING_CLOSED`, ranking and recap |
   | Events | one today, one later | only in January |
   | Lists | published | one open |
   | Members | one with votes missing, one who finished the lote, one admin | one who added nothing to the open list, one with nothing pending |

5. **Seed, `tests/e2e/seed.ts`**, on top of `tests/integration/factories.ts`. Invented names only. Every seeded name and title carries one marker word, which the session tests look for.
6. **Config, fixtures, sessions:** `playwright.config.ts` (projects `phone` and `desktop`, plus a setup project that signs in once per member and saves the session), `tests/e2e/fixtures.ts` (network rules, poster check, console and crash check, browser date).
7. **Nightly workflow, `.github/workflows/nightly-e2e.yml`:** `schedule` and `workflow_dispatch`. The test job has `contents: read` only. A second job, only when the first fails, has `issues: write` only, does not check out the repo and runs none of its code. The report and traces are uploaded on failure and kept 7 days.
8. **`knip.json`, `.gitignore`** as needed.

## Tests

Run at both sizes unless noted.

- **Session:** sign in with the form, land on `/home`, sign out. No session goes to sign-in. An expired session goes to sign-in.
- **Invented cookie:** for every signed-in page, neither the HTML nor the RSC response holds the marker word, and the browser ends at sign-in. The same request with a real session does hold it on the pages that show data, so the test cannot pass by looking for the wrong thing. (HTTP part: once.)
- **MAM:** filter, change page, open a movie, close it with back.
- **Movie sheet from a card:** closes with X, Escape and back, with View Transitions on and with reduced motion. Each time: the URL loses `?movie=`, the dialog is gone, the card's poster is visible again. Waits for those states, never for a time.
- **"La vi":** mark a movie, the progress goes up by one, and it is still there after a reload.
- **Calendar:** at year end, the January events show under "Próximos eventos" (#204).
- **`/home`:** the four cases: open lote with votes missing, event today, open list to fill, nothing pending. "Tomorrow" stays covered by the unit tests.
- **IMDB LTA in `RATING_OPEN`:** `/imdb-lta/ranking` redirects to the lote; Revisar and Estadísticas hold no group average or count, in the text or in the data sent. The admin page does show that average, which proves the seed has one.
- **Smoke:** every signed-in page opens with a heading, no error screen, no console error and no crash. The list is compared with the `page.tsx` files, so a new page without an entry fails.
- **Posters, on every page above:** each `image.tmdb.org` URL is `/t/p/w<number>/<file>`; a malformed or `original` one fails.

## How we know it works

- `pnpm test:e2e` passes three times in a row locally.
- Undoing the `posterSrc()` fix (#202) makes it fail; then it is restored.
- `.env` is not read: checked with a temporary `.env.production.local` holding one made-up variable, removed afterwards.
- A server asked to send a Telegram message, an email, a Discord call and an upload is refused, and the log shows it.
- `pnpm typecheck` and TypeScript 5.9, lint, knip, unit and integration tests pass. The build and the unit tests do not run at the same time.

## Docs

- `docs/CONVENTIONS.md` (Tests): how to run it, and when to write a browser test instead of a unit test.
- `docs/DECISIONS.md`: why nightly and not on PRs, why outside hosts are refused, why two servers.
- `README.md`: one line in the tests section.

## CI time

No new job on PRs. `pnpm install` gets about 19 MB more (Playwright's code, no browser), only when the dependency cache is rebuilt; type checking and lint read a few more files. `master` today takes about 70 s. The PR compares the times.

## Out of scope

- axe and page weight (next PRs), the smoke test on PRs, Safari and Firefox.
- Closing the failure issue by itself when a night passes.
- The nightly run cannot be tried before merging: scheduled and manual runs need the workflow on the default branch.
