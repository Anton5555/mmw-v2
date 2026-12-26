# MMW v2

Private film-club app (Next.js App Router, React 19, Prisma 7, Better Auth). UI copy is Spanish. The sidebar is ¿Qué veo?, Listas, Calendario, MAM, IMDB LTA, Top del Año, Oscalos, and Sobre la app; below `lg` a bottom tab bar (Inicio, ¿Qué veo?, MAM, IMDB LTA, Más) replaces the header hamburger.

Read [docs/INDEX.md](docs/INDEX.md) before changing a feature. Product rules live in [docs/BUSINESS_LOGIC.md](docs/BUSINESS_LOGIC.md). Why those rules exist, and what was rejected, lives in [docs/DECISIONS.md](docs/DECISIONS.md). Decisions made but not built yet are open GitHub issues labelled `decision`, recorded with `/decide` and no PR; the PR that builds one closes it and moves its rule into the docs. The docs describe only what this tree does.

## How to work in this repo

- Feature work goes through `/feature` (`.claude/skills/feature/SKILL.md`): Opus asks questions and plans, you approve, the `implementer` agent (Sonnet) builds, `checks` (Haiku) runs typecheck/lint/tests, and `reviewer` reviews every change (Opus for Large, a light Sonnet pass for Small). A Stop hook (`.claude/hooks/typecheck-on-stop.mjs`) keeps the implementer working until `pnpm typecheck` passes. Plans for Large changes go in `docs/plans/`. Every change ends as a PR against `master`; the user always merges, so never merge, enable auto-merge or push to `master`. Agents live in `.claude/agents/`; `Explore` there overrides the built-in one to run on Haiku.

- Package manager is pnpm. Default branch is `master`.
- Git hooks (`lefthook.yml`) lint staged files on commit and run `pnpm typecheck`, `pnpm lint` and `pnpm knip` on push. Don't bypass them with `--no-verify`; in a new worktree run `pnpm install` first.
- React Compiler is on (`reactCompiler: true`). Do not add `useMemo`, `useCallback`, or `React.memo` unless a profile shows a real bottleneck.
- Authenticate inside every server action and route handler. `src/proxy.ts` only checks that a session cookie exists.
- After a Prisma schema change: `pnpm db:generate`, then `pnpm db:migrate:create <name>` (does not apply SQL), review the SQL, then `pnpm db:migrate:deploy` against your local database. Production migrates itself: the Vercel production build runs `db:migrate:deploy` before `next build` (`vercel.json`), so merging the PR is enough. Preview builds migrate only `mmw-v2-dev` through `scripts/db/vercel-migrate.mjs`, and the guards fail a preview whose DB or storage vars point at production. Never run it against production by hand, and do not `db:push` against a shared database.
- Runtime queries use `DATABASE_URL` through `@/lib/db`. The Prisma CLI uses `DIRECT_URL` (`prisma.config.ts`).
- New env vars go in `src/env.ts`, `tests/env.ts`, and CI together. Never commit or document secret values.
- Keep CI fast: a PR run should finish in under 90 s, start to end. Before adding a test, dependency, build step or CI job, think about what it adds to the slowest job. After opening a PR, compare its job times (`gh pr checks <n>`) with a recent `master` run. If the PR makes CI clearly slower or pushes it past 90 s, fix that in the PR or tell the user why not. Never buy speed by skipping a check or dropping a test that protects a rule.
- Tests sit next to the code (`*.test.ts`). Integration tests (`*.integration.test.ts`) hit real Postgres. See [docs/CONVENTIONS.md](docs/CONVENTIONS.md).
- Do not reset or scrub a database unless the user asks. A past MAM repair lost reviews that way.

## Easy to get wrong

- Admin checks in pages and IMDB LTA / Oscars / list actions use the string `admin` (Better Auth). The profile form compares against `ADMIN`. The Prisma `UserRole` enum is not the column type; `User.role` is a string.
- The member profile (`/miembro/[slug]`) shows IMDB LTA only as trivia wins and, at `RATING_CLOSED`, nominations: no scores, counts or rankings, ever. `User.slug` is set once in `user.create.after` (never fails sign-up).
- Every `'use server'` export returns `serverAction({ name, fallback }, fn)` from `@/lib/errors`, and a message meant for the user is `throw new AppError('…')`. A plain `Error` is a bug: Sentry gets it and the user sees the fallback. Production replaces a thrown message with React #441, which is why actions never throw to the client. Clients read the result through `runAction` (`@/lib/run-action`). `src/lib/actions/server-actions.guard.test.ts` fails for an action that skips the wrapper; the only file it allows is the sign-up VIP check (`verifyVipCode`).
- Sign-up is VIP-gated on the server (`src/lib/vip.ts`), not only in the form. Google cannot create a user on sign-in (`disableImplicitSignUp`).
- App rate limits use the `appRateLimit` table (`src/lib/rate-limit.ts`), never Better Auth's `rateLimit`. Better Auth deletes every `rateLimit` row older than its longest window (60 s), whatever its key.
- Previews use the Supabase project `mmw-v2-dev`, never production. Preview-scoped env vars (database and storage) must point there, or the build (`scripts/db/vercel-migrate.mjs`) and runtime (`src/lib/db.ts`, `src/lib/utils/s3.ts`) guards fail on purpose. Google sign-in is hidden on previews.
- IMDB LTA scores are hidden from members until `RATING_CLOSED`. Admins can see them on `/imdb-lta/admin` during the season.
- `docs/IMDB_LTA.md` is the original phase plan. Several of its rules were later reversed. Current behavior is in [docs/BUSINESS_LOGIC.md](docs/BUSINESS_LOGIC.md).
- `Movie.title` is TMDB's default title (usually English): imports go through `/3/find` with no `language`. TMDB name search (`searchMovieByName`) uses `en-US` on purpose so its rows match the saved titles. Changing `language` changes which titles a query matches, not just how they display.
- Revisar (`/imdb-lta/rate`) has the progress card and your own nominations. Personal stats live on the Estadísticas tab (`/imdb-lta/stats`, `src/lib/api/imdb-lta-dashboard.ts`). It must never show group scores, rating counts or rankings, not even anonymous club totals. See DECISIONS "Estadísticas shows only personal stats".
