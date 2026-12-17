# One way to handle server action errors

> **Status:** both PRs are built. PR 2 is stacked on PR 1 (branch `fix/server-action-errors`, PR #159) instead of being cut from master after the merge.

## Goal

When a server action fails for a reason the member should know about ("Ya puntuaste esta película", "Esta edición ya no acepta votos"), the member sees that message in production. Today 20 actions throw those messages, and in production Next.js replaces them with React #441, so the member sees a generic error instead. The rest of the actions already return `{ ok, error }`, but through three different helpers that disagree on when an internal message reaches the UI.

After this change, every `'use server'` export goes through one wrapper that tells expected failures (shown to the user, not reported) from bugs (reported to Sentry with the action name, user sees a fallback message). A test keeps new actions from skipping it.

Two PRs, one plan:

- **PR 1** (`fix/server-action-errors`): the shared helper and the 20 actions that still throw, with their clients and the data-layer messages they surface. This fixes what members see.
- **PR 2** (`chore/server-action-errors-unify`, from master after PR 1 merges): the remaining result-returning actions move onto the shared helper; `runTriviaAction`, `failure()`, `toFailure()`, `ListActionError`, `ListActionResult`, `TriviaActionResult` and the local `ActionResult` types are deleted; the guard test becomes strict.

## Decisions

- **Two PRs** (user's answer), split as above.
- **Admins see only known errors** (user's answer). An admin-only action no longer shows a raw error message. Known admin-facing failures get a clear `AppError`, with the detail where it helps (Telegram: `No se pudo enviar a Telegram: <detail>`). Anything else shows the action's fallback and goes to Sentry. This replaces `toFailure(..., { exposeMessage: true })`, `failure()` and `runTriviaAction`'s message passthrough.
- **All actions, reads too** (user's answer): search, lookup, load more and movie-sheet actions also return a result. The guard test has no exceptions except the sign-up action (see Assumptions).
- **Per-action fallbacks** (user's answer): each action passes its own Spanish fallback, reusing the text its client shows today (e.g. `Error al guardar el puntaje`, `No se pudo guardar`). No single generic string.
- **Sentry reporting keeps one event per bug, with the action name.** The wrapper reports an unexpected error by calling `console.error` inside `Sentry.withScope` with tag `action: <name>`. `captureConsoleIntegration` (already on for server and edge) turns that into one event that carries the tag, and the Vercel logs keep the error. Calling `Sentry.captureException` as well would send it twice. Expected failures (`AppError`, `ZodError`) send nothing, so they don't use up the free quota.
- **Assumption:** Next.js control-flow errors (`redirect`, `notFound`, `forbidden`, `unauthorized`) are rethrown with `unstable_rethrow` before anything else. No action uses them today, but the wrapper must not swallow them.
- **Assumption:** Zod failures show `Los datos enviados no son válidos` (the text `toFailure` already uses). Trivia's `Datos inválidos` changes to it in PR 2.
- **Assumption:** the board actions (board is turned off) are migrated too, so the guard test needs no exceptions for them.

## Rules touched

- CLAUDE.md: "Authenticate inside every server action and route handler." The wrapper does not authenticate for you. Each action still calls `requireUser()` / `requireAdmin()` (or its own session check) inside the wrapped function. Admin checks compare `session.user.role === 'admin'`.
- CLAUDE.md: "Server actions return `{ ok, error }` for expected failures. Production replaces a thrown message with React #441." This change makes that rule true for every action, so the line gets updated to name the helper.
- DECISIONS "Sentry collects stack traces, error messages and the member id, nothing else": never put action input, a password, the VIP code or a score into an `AppError` message, a log line or a Sentry tag. The wrapper logs the error only, never its arguments.
- DECISIONS "Server `console.error` is captured instead of instrumenting each catch": stays true. The wrapper relies on it. Update the entry to say that actions go through `serverAction` and are tagged with their name.
- CLAUDE.md: IMDB LTA scores are hidden from members until `RATING_CLOSED`. Error messages must not reveal scores or counts. No current message does. Keep it that way when rewording.
- React Compiler: no `useMemo` / `useCallback` in the client helper.

## Changes

### PR 1

1. **`src/lib/errors.ts`** (new):
   - `class AppError extends Error`: an expected failure whose message is safe to show the user. `name = 'AppError'`.
   - `type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }`.
   - `NOT_AUTHORIZED = 'No autorizado'` (moved from `lib/lists/action-result.ts`; re-export it from there until PR 2 deletes that file).
   - `toActionFailure(error, { action, fallback })`: AppError gives its message. ZodError gives `Los datos enviados no son válidos`. Anything else runs `Sentry.withScope(scope => { scope.setTag('action', action); console.error(`[action] ${action} failed:`, error); })` and gives `fallback`.
   - `serverAction<T extends object>(meta: { name: string; fallback: string }, fn: () => Promise<T>): Promise<ActionResult<T>>`: `try { return { ok: true, ...(await fn()) } } catch (e) { unstable_rethrow(e); return toActionFailure(e, meta) }`. A `fn` that wants to return a plain value wraps it: `{ data }` / `{ movies }`, whatever reads best at the caller.
   - `requireUser()` / `requireAdmin()` in `src/lib/auth-guards.ts` (new, server-only): get the session with `auth.api.getSession({ headers: await headers() })`. They throw `AppError(NOT_AUTHORIZED)`, and `requireAdmin` also checks `role === 'admin'`. Before writing them, check for existing helpers with the same job (`bonus-nomination.ts`, `trivia.ts`, `src/lib/get-session.ts`) and reuse or move one instead of adding a third copy. PR 2 deletes the local copies.
2. **`src/lib/errors.test.ts`** (new): AppError → its message, no `console.error`. ZodError → the Zod text, no `console.error`. A plain `Error('boom')` → fallback, `console.error` called once and `boom` not in the result. A redirect error (`redirect('/x')` inside `fn`) is rethrown. A success merges the returned fields with `ok: true`.
3. **Data-layer messages the 20 actions surface become `AppError`.** Only the throws whose message a member or admin should read. An invariant that means "bug" stays a plain `Error`. Files: `src/lib/api/imdb-lta.ts` (the Spanish ones, e.g. lines ~238, 278, 294, 939, 946, 980, 1013), plus whatever `events`, `board`, `movies` and Oscars code the actions below call. Update existing tests that assert on `Error` with these messages, if they check the class.
4. **The 20 throwing actions** go through `serverAction`, with auth inside and every Spanish `throw new Error('…')` turned into `throw new AppError('…')`:
   - board: `create-board-post`, `delete-board-post`, `reorder-board-posts`, `update-board-post`
   - events: `create-event`, `delete-event`, `update-event`
   - imdb-lta: `add-nomination`, `lookup-movie`, `mark-not-seen`, `mark-want-to-watch`, `remove-nomination`, `search-nominations`, `set-want-to-watch`, `submit-nominations`, `submit-rating`, `update-phase`
   - lists: `load-more-movies`
   - movies: `get-movie-sheet-data`
   - oscars: `submit-ballot` (keep the cutoff message with the ceremony time; the email send stays as is)
   Keep each action's exported name and arguments. Only the return type changes. `revalidatePath` / `updateTag` / `after()` calls stay inside `fn`, after the work succeeds.
5. **Client helper `src/lib/run-action.ts`** (new, client-safe, no server imports): `async function runAction<T>(promise: Promise<ActionResult<T>>, opts?: { success?: string }): Promise<(ActionResult<T> & { ok: true }) | null>`. It awaits, shows `toast.error(result.error)` on failure and `toast.success(opts.success)` when given, and returns the success result or `null`. A network or transport failure (the promise rejects) calls `Sentry.captureException`, toasts `No se pudo conectar. Probá de nuevo.` and returns `null`. Plus a unit test.
6. **The clients of the 20 actions** use `runAction` (or check `result.ok` themselves where they need custom UI, e.g. inline form errors) instead of `try/catch` + `error instanceof Error ? error.message : '…'`:
   - `src/app/(authed)/board/_components/{create-post-dialog,delete-post-dialog,edit-post-dialog,board-page-client}.tsx`
   - `src/app/(authed)/calendar/_components/{create-event-dialog,delete-event-dialog,edit-event-dialog}.tsx`
   - `src/app/(authed)/imdb-lta/_components/{nomination-builder,imdb-lta-admin-phase-switcher}.tsx`
   - `src/app/(authed)/imdb-lta/lote/_components/batch-deck-client.tsx`
   - `src/app/(authed)/imdb-lta/rate/_components/rating-page-client.tsx`
   - `src/components/{movie-search,movie-grid}.tsx`, `src/components/movie/movie-sheet-host.tsx`
   - `src/components/oscars/oscar-ballot-form.tsx`
   Keep optimistic-update rollbacks where they exist: roll back when the result is not ok, as the `catch` does today.
7. **Guard test `src/lib/actions/server-actions.guard.test.ts`** (new): reads every file under `src` that starts with `'use server'`, and fails if an exported async function or exported arrow function body does not start with `return serverAction(`. PR 1 keeps an explicit allowlist of the files PR 2 migrates, plus `src/app/(auth)/sign-up/actions.ts`. A file on the allowlist that already passes fails the test too, so the list can only shrink. A regex or the TypeScript compiler API, whichever is simpler and reliable. No new dependency.
8. **Action tests that exist for these 20** (`*.test.ts` next to them): update their expectations from `rejects.toThrow('…')` to `{ ok: false, error: '…' }`.

### PR 2

From master after PR 1 merges.

9. Move the remaining actions onto `serverAction` / `AppError` / `ActionResult`:
   - lists (all, `ListActionError` → `AppError`; `src/lib/api/lists.ts`, `src/lib/api/year-top-submission.ts`)
   - year-tops (all)
   - imdb-lta: `trivia.ts` (data-layer throws in `src/lib/api/imdb-lta-trivia.ts` that admins should read become `AppError`), `bonus-nomination.ts` (and `src/lib/api/imdb-lta-bonus.ts`), `discuss-batch-movie`, `remind-batch`, `rotate-batch` (and `src/lib/api/imdb-lta-batches.ts`). Telegram failures become `AppError('No se pudo enviar a Telegram: <detail>')`, the detail being the Telegram error message, never payload data.
   - movies: `import-tmdb-movie`, `palette-context`, `search-movies`, `search-tmdb`, `set-movie-seen`
   - oscars: `edition-setup`, `set-winners`
   - users: `get-streaming-provider-options`, `update-user`
   - `ListActionResult`'s `telegramFailed?: true` becomes a success field returned by `fn` (`{ telegramFailed: true }`), not a special type.
10. Their clients switch to the shared `ActionResult` type and `runAction` where it fits. That includes the `run` helpers in `year-tops/admin-panel.tsx`, `year-tops/my-top-editor.tsx`, `list-collab-panel.tsx` and `imdb-lta-trivia-panel.tsx`, which collapse into `runAction`.
11. Delete `src/lib/lists/action-result.ts`, `runTriviaAction` / `TriviaActionResult`, `failure()` / the local `ActionResult` in `bonus-nomination.ts`, and the per-file `requireUser` / `requireAdmin` copies. `pnpm knip` must pass.
12. Guard test: empty the allowlist except sign-up.

## Tests

Not a product-rule change, so no tests-first list. Instead:

- `src/lib/errors.test.ts`, `src/lib/run-action.test.ts`, and the guard test (step 7).
- Existing action tests updated to the result shape, in both PRs.
- `pnpm typecheck`, `pnpm lint`, `pnpm knip`, `pnpm test`. Integration tests too, because the data-layer files that run Prisma queries are edited, even though no query changes.

## Docs

- **CLAUDE.md** "Easy to get wrong": replace the line "Server actions return `{ ok, error }` for expected failures…" with: every `'use server'` export returns `serverAction({ name, fallback }, fn)` from `@/lib/errors`, and a message for the user is `throw new AppError('…')`. A plain `Error` is a bug: Sentry gets it and the user sees the fallback. (PR 1.)
- **docs/CONVENTIONS.md**: a short "Server action errors" section: `AppError` vs `Error`, `serverAction`, `runAction`, no input in messages. Update the existing Sentry line (`console.error` on the server reaches Sentry; actions are tagged by the wrapper). (PR 1.)
- **docs/DECISIONS.md**: a new **Verified** entry, "One wrapper for server action errors". Why: #441 hid messages, three helpers disagreed, Sentry had no action context. Rejected: next-safe-action (a dependency for a 40-line helper) and explicit `captureException` alongside console capture (duplicate events). Also amend "Server `console.error` is captured…" (PR 1). PR 2 records "Admins see only known errors" in the same entry.
- **docs/ARCHITECTURE.md** "Error monitoring": one line on the `action` tag. (PR 1.)

## Out of scope

- Route handlers and cron routes: Sentry already covers them through `onRequestError` and `withMonitor`.
- Page and data-loader errors: those go to `error.tsx` / `global-error.tsx`, which already report to Sentry.
- `src/app/(auth)/sign-up/actions.ts` (`verifyVipCode`): it runs before sign-in, returns a plain boolean and cannot fail in a way the user should read. Leave it as it is and keep it on the guard's allowlist.
- Browser `console.error` capture: stays off.
- Rewording existing Spanish messages, beyond the Zod text named above.
