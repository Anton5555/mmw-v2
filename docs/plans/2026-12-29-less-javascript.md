# Load less JavaScript (issue #205)

**Goal.** Main pages load about 200 KB less compressed JavaScript. `/privacy` loads no Zod; `/home` loads no `motion` before a list is opened. Nothing a member sees or does changes.

## Measurements (production build, gzip KB of every script the page loads up front)

| Page | Before | Issue fixes only | With both dialogs on demand |
| --- | --- | --- | --- |
| `/privacy` | 361.5 | 272.2 | 272.2 |
| `/home` | 596.5 | 541.3 | 398.6 |
| `/mam` | 575.2 | 520.0 | 400.5 |

These come from throwaway prototypes. The prototypes had no slate at all, so final `/home` and `/mam` numbers will be slightly higher. Both of the issue's hypotheses hold. Zod stays on signed-in pages only because the header imports `ProfileForm` (every page) and `NextEvents` imports `EditEventSheet` (`/home`).

## Result (measured after the build, against master `3e01f3f`)

| Page | Up front, before | Up front, after | All scripts about 6 s after opening, before | After |
| --- | --- | --- | --- | --- |
| `/privacy` | 361.5 | 272.2 | 566.2 | 369.7 |
| `/home` | 597.3 | 400.8 | 615.5 | 594.8 |
| `/mam` | 576.1 | 402.9 | 627.6 | 607.2 |

The last two columns include what Next preloads in the background for visible links (desktop width). The menu links to Oscalos, Calendario, ¿Qué veo? and IMDB LTA still bring `motion` and Zod that way. At phone width the tab bar has no link to Oscalos, so only Zod comes: 518.8 KB on `/home` and 534.9 KB on `/mam`.

## Answers and assumptions

- The slate becomes plain CSS keyframes instead of a lazily loaded `motion` component: same look and timing, no download, so no delay on the first click.
- The two dialogs load on demand (step 5).

## Rules touched

- CLAUDE.md: no `useMemo`/`useCallback`/`memo`; UI copy is Spanish; CI stays under 90 s.
- `jitless` must stay on for every Zod schema in the browser (Sentry MMW-V2-C).
- Do not edit any `page.tsx` under `src/app/(authed)/`: a sibling session owns them.
- PR 217 edits `batch-deck-client.tsx`, `oscar-ballot-form.tsx` and `oscar-summary.tsx`: keep the diff there minimal, no re-indenting.

## Changes

1. **Zod config.** `src/instrumentation-client.ts`: `import { config } from 'zod/v4/core'`, call `config({ jitless: true })`. Extend the comment: importing `z` pulls every locale into every page; the config lives on `globalThis`, so it reaches schemas built with `zod`.
2. **Slate in CSS.** `film-slate.tsx`, `film-slate-wrapper.tsx`, `film-slate-context.tsx`, `globals.css`. No `motion/react` import in any of them.
   - Overlay enters with opacity 0 to 1 and scale 0.96 to 1, 150 ms, `--ease-out`; leaves with opacity to 0, 150 ms.
   - Hinge rotates -30deg to 0 around its bottom-left corner, 350 ms after a 50 ms delay, with a slight overshoot (about 3%, like the current spring), and fires `onAnimationComplete` from its own `onAnimationEnd`.
   - Same sequence as today: clap, 150 ms hold, `router.push`, fade out, unmount. Remove the element only when the overlay's own exit animation ends.
   - The context reads `window.matchMedia('(prefers-reduced-motion: reduce)').matches` inside `triggerSlate`; when it matches, navigate at once with no slate.
3. **`MotionProvider` next to what animates.** Remove it from `src/app/layout.tsx`. Wrap the output of `BatchDeckClient`, `OscarBallotForm`, `OscarPredictionsView`, `OscarResultsView`, `OscarSummary`, `OscarWinnersForm` and `YearTopMovieGridWrapper`. Do it by renaming the current component to a private `…Content` and exporting a small wrapper with the old name and props, so the JSX is not re-indented.
4. **Guard.** `src/components/shared/motion-provider.guard.test.ts`: every non-test file under `src` that imports `motion` from `motion/react` must also use `<MotionProvider>`. Read files synchronously; no new dependency.
5. **Dialogs on demand.**
   - `nav-user.tsx`: `ProfileForm` through `next/dynamic` (`ssr: false`). Mount it the first time it opens and keep it mounted, so the close animation still plays. Start the import when the account menu opens, so "Ajustes" is not delayed.
   - `next-events.tsx`: `EditEventSheet` through `next/dynamic` (`ssr: false`); it already mounts only when an event is being edited. Start the import on pointer enter or focus of "Editar".

## Tests

- `instrumentation-client`: importing it leaves `jitless` on in the config that `zod` itself uses (`z.config()`), with Sentry mocked.
- Film slate: a click shows the slate, and the route is pushed after the clap and the hold; with reduced motion the route is pushed at once and no slate renders.
- The guard from step 4.
- `nav-user`: "Ajustes" opens the profile dialog.

## Browser test (production build, port 3105)

- `/home` and `/lists`: open a list; the slate plays on the first click and the list opens. Repeat with reduced motion.
- "Ajustes" opens, closes and reopens. "Editar" on an event opens the sheet; do not save.
- Oscalos, lote deck and a year top render and animate; with reduced motion there are no transform animations. Do not submit anything.
- Console: no CSP eval report on a page that parses with Zod (`/sign-in`, profile dialog).

## Docs

- `docs/CONVENTIONS.md`: a component that uses `motion` wraps itself in `MotionProvider`; heavy form dialogs in shared chrome load on demand.
- `docs/DECISIONS.md`: why the slate is CSS and why `MotionProvider` left the root layout; rejected: lazy-loading the `motion` slate.

## CI time

A handful of unit tests, well under 2 s. No new dependency, step or job.

## Out of scope

- Zod on `/imdb-lta/*` and `/oscars/results`, and on pages with their own forms.
- `events-calendar.tsx` on `/calendar`.
