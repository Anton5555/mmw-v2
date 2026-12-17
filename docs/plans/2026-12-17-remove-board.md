# Remove the community board (Tablero)

## Goal

The post-it board ("Tablero", `/board`) was built, then switched off with `BOARD_ENABLED = false` and kept in the tree. An auth review found its actions never Zod-parse their input and `reorderBoardPostsAction` lets any member reorder every post. Rather than fix code nobody can reach, the user decided to delete the board entirely: code, route, API, flag, Realtime wiring, the Lexical dependency, and the `BoardPost` table.

## Decisions

- Delete everything, including the `BoardPost` table and its rows. Merging the PR drops the table in production (Vercel build runs `db:migrate:deploy`). The user decided this; no data export is part of this change.
- `/board` is not redirected any more. With the route gone it is an ordinary 404 inside the authed group, like any unknown path.
- `lexical` and `@lexical/react` are used only by the board: remove them, with `src/lib/utils/lexical.ts`, its test and `src/lib/types/lexical.ts`.
- `@atlaskit/pragmatic-drag-and-drop` (and `-auto-scroll`, `-hitbox`) stay: Mi Top (`src/components/year-tops/`) uses them.
- The old migration `20261217120000_supabase_rls_lockdown` stays untouched (applied migrations are never edited). It runs before the new one, so a fresh database still creates, grants on, then drops `BoardPost`.
- Based on `origin/master`, not on the `serverAction` refactor branch (#162): that branch is behind master and lacks the RLS migration. #162 edits board action files this change deletes; whichever lands second resolves a modify/delete conflict by keeping the deletion.

## Rules touched

- DECISIONS "Board stays in the tree but off" is superseded.
- CLAUDE.md: Prisma schema change workflow (`db:generate`, `db:migrate:create`, review SQL, `db:migrate:deploy` locally only; never against production).
- HISTORY "Do not revive a second board implementation" stays true.

## Changes

1. **Schema.** Remove `model BoardPost` and the `BoardPost BoardPost[]` relation on `User` in `prisma/schema.prisma`. `pnpm db:generate`, then `pnpm db:migrate:create remove_board`. Review the SQL: it should only drop the `BoardPost_createdBy_fkey` FK and the `BoardPost` table (its index and RLS policy go with the table, and Postgres removes it from the `supabase_realtime` publication automatically). Then `pnpm db:migrate:deploy` against the local database (`localhost:5433/mmw_dev`).
2. **Code deletions.**
   - `src/app/(authed)/board/**`
   - `src/app/api/board/route.ts`
   - `src/lib/actions/board/**` (including `board-actions.test.ts`)
   - `src/lib/validations/board.ts`, `src/lib/types/board.ts`, `src/lib/hooks/useBoardStream.ts`
   - `src/components/board/lexical-editor.tsx`
   - `src/lib/utils/lexical.ts`, `src/lib/utils/lexical.test.ts`, `src/lib/types/lexical.ts`
   - `src/lib/config/features.ts` (its only export is `BOARD_ENABLED`)
3. **References.** `src/proxy.ts` (import and `/board` redirect), `src/lib/nav-items.ts` (import, conditional entry, comment), `src/components/shared/breadcrumbs-nav.tsx` (`board: 'Tablero'`).
4. **Dependencies.** `pnpm remove lexical @lexical/react`.
5. **Docs.**
   - `CLAUDE.md`: drop "The community board exists in code and is turned off."
   - `docs/BUSINESS_LOGIC.md`: delete the `## Board` section.
   - `docs/DECISIONS.md`: replace "Board stays in the tree but off" with "Board deleted" (why: unreachable code with unvalidated actions and an over-broad reorder; rejected: fixing it while off). In "Mi Top drag and drop is an extra", drop "same library as the board".
   - `docs/HISTORY.md`: record the old rule (board kept behind `BOARD_ENABLED`, Dec 2026 deleted with its table) in the board history bullet.
   - `docs/ARCHITECTURE.md`: request-path diagram and proxy paragraph, Security RLS bullet (grants now on `OscarCategory`, `OscarBallot`), feature table Board row, Realtime section.
   - `docs/SUPABASE_REALTIME.md` and `docs/INDEX.md`: Oscar tables only; the recovery step says to leave out the `BoardPost` lines of the lockdown SQL, since the table no longer exists.
6. **Leftovers.** `pnpm knip`, then grep for `board`/`Board`/`BOARD_`/`lexical`/`Tablero` (excluding leaderboard, dashboard, keyboard, scoreboard).

## Tests

No product rule changes, so no tests first. `board-actions.test.ts` and `lexical.test.ts` go with their code. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm knip`; integration tests too, because the schema changes.

## Docs

CLAUDE.md, BUSINESS_LOGIC, DECISIONS, HISTORY, ARCHITECTURE, SUPABASE_REALTIME, INDEX (see step 5).

## Out of scope

- Editing the applied `supabase_rls_lockdown` migration.
- Exporting existing board posts before the drop.
- Plan files under `docs/plans/` that mention the board (historical).
