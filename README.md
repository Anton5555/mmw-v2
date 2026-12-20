# MMW v2

A private platform for a film club of about 40 members. It runs the club's yearly traditions in one place: leagues, polls, award predictions and a daily "what should I watch" picker. I design, build and run it on my own, in production since January 2026. The UI is in Spanish.

**Stack:** Next.js 16 (App Router, React 19, React Compiler, Cache Components) · TypeScript · Prisma 7 · PostgreSQL (Supabase) · Better Auth · Tailwind 4 / Radix · Vitest · Sentry · Vercel

## What it does

| Feature | What it is |
| --- | --- |
| **¿Qué veo hoy?** | Recommends club-approved movies streaming in your country on your services, hiding what you've already seen (TMDB watch providers). |
| **IMDB LTA** | A season-long vote: members nominate, rate in batches, then a ranking is revealed. Phases are driven by a database row, and scores stay hidden until voting closes. |
| **Oscalos** | Oscar predictions with results that stream in live during the ceremony (Supabase Realtime), plus an archive of past editions. |
| **MAM** | The club's all-time movie league, with cached scores and per-member and per-movie pages. |
| **Year tops** | Each member submits a yearly top. Stats are computed on publish and cached. |
| **Lists, calendar, profiles** | Curated lists with "seen" progress, a club calendar with Telegram notifications, and member profiles. |

## Engineering highlights

- **Security by default.** Every server action authenticates itself and the proxy only does an optimistic cookie check. Row-level security is on for every Supabase table. Rate limits are stored in Postgres so serverless instances share them. Avatar uploads are validated by their magic bytes, and a CSP is in report-only rollout through Sentry.
- **Errors that don't leak.** Every server action is wrapped in a `serverAction` helper. User-facing errors are typed (`AppError`), anything else goes to Sentry, and a test fails if a new action skips the wrapper.
- **Real tests.** More than 110 test files. Unit tests mock the database. Integration tests run Prisma against a real PostgreSQL 17 started for each run (no Docker) with the actual migrations applied.
- **Safe migrations.** Production migrates itself during the Vercel build, so merging is the deploy.
- **CI and hooks.** GitHub Actions runs typecheck, lint, unit tests, integration tests and `next build` on every PR. Lefthook runs the same checks on push, and knip catches dead code.

## How it's built: agentic workflow

Features are built with Claude Code agents, inside guardrails I designed. More than 170 PRs have been merged since January 2026.

- **`/feature` pipeline** ([`.claude/skills/feature`](.claude/skills/feature/SKILL.md)): Opus asks questions and writes a plan, and I approve it. An `implementer` agent builds it, a `checks` agent runs typecheck, lint and tests, and a `reviewer` agent reviews every change. Large changes get a written plan in [`docs/plans/`](docs/plans/).
- **Hooks as guardrails**: a Stop hook keeps the implementer going until `pnpm typecheck` passes, a file hook lints each edit, and a Bash guard blocks dangerous commands.
- **Docs the agents can trust**: [`CLAUDE.md`](CLAUDE.md) holds the non-obvious rules. Product rules are in [`docs/BUSINESS_LOGIC.md`](docs/BUSINESS_LOGIC.md), and decisions with their rejected alternatives are in [`docs/DECISIONS.md`](docs/DECISIONS.md).
- **I stay the merge gate**: every change ends as a PR, agents never merge or push to `master`, and I review before merging.

Backlog and decisions live in GitHub Issues and the [project board](https://github.com/users/Anton5555/projects/1).

---

# Development

```bash
pnpm install
cp .env.example .env   # fill in values
pnpm db:generate
pnpm dev
```

## Testing and CI

```bash
pnpm test            # run unit tests once (vitest)
pnpm test:integration # run integration tests against a real PostgreSQL
pnpm test:watch      # watch mode
pnpm test:coverage   # with coverage report in ./coverage
pnpm typecheck       # TypeScript 7 (native) tsc --noEmit; the `typescript` package stays 5.x for ESLint, Next and editors
pnpm lint            # oxlint, then eslint for the one rule oxlint lacks
```

- Tests are colocated as `*.test.ts(x)` next to the code they cover. Unit tests need no database or network: `@/lib/db`, `@/lib/auth` and `fetch` are mocked per test.
- `vitest.setup.ts` loads dummy env vars from `tests/env.ts` so `@/env` validates, and stubs `next/cache`.
- Component tests opt into jsdom with a `// @vitest-environment jsdom` comment at the top of the file.
- **Integration tests** (`*.integration.test.ts`) run the real Prisma client against a real PostgreSQL 17 that is started for the run (npm `embedded-postgres`, no Docker needed), with the actual migrations applied via `prisma migrate deploy`. Use them for what mocks can't verify: raw SQL, unique-constraint errors, transactions, concurrency and aggregates. Tests call `resetDatabase()` in `beforeEach` and build data with the helpers in `tests/integration/factories.ts`. To use your own local database instead, set `TEST_DATABASE_URL`; it must be on `localhost` and its name must contain `test` (tests truncate every table, and the runner refuses anything else).
- GitHub Actions (`.github/workflows/ci.yml`) runs typecheck + lint, unit tests, integration tests, and `next build` on every PR and push to `master`.
- **Git hooks** ([lefthook](https://lefthook.dev), `lefthook.yml`) install with `pnpm install`. `pre-commit` runs oxlint and ESLint with `--fix` on the staged files and re-stages the fixes; `pre-push` runs `pnpm typecheck`, `pnpm lint` and `pnpm knip`, the same commands as CI's `Typecheck & lint` job. A new `git worktree` needs its own `pnpm install` before committing. If a hook is slow or wrong, fix the hook rather than skipping it with `--no-verify`.

## Database Setup and Migrations

To work with the database, follow these steps in order:

1. Generate Prisma Client (required after schema changes):

```bash
pnpm db:generate
```

2. Create a new migration **without applying it**:

```bash
pnpm db:migrate:create your_migration_name
```

This will create a new folder under `prisma/migrations/<timestamp>_your_migration_name/` with the SQL changes, but it will **not** touch your database. Review the generated SQL if needed.

3. Apply pending migrations to your local database:

```bash
pnpm db:migrate:deploy
```

This runs all unapplied migrations (including the one created in step 2) against the database pointed to by your `DIRECT_URL`.

4. Commit the migration folder. **Production migrates automatically:** the Vercel production build (`vercel.json`) runs `pnpm db:migrate:deploy` before `pnpm build`, so merging to `master` applies it. A failed migration fails the deploy; preview deployments don't migrate. Don't run migrations against production by hand.

5. (Optional) To view and edit your data through Prisma Studio:

```bash
pnpm db:studio
```

> **Note:** For development-only changes against a **separate** throwaway database (not production), you can use:

```bash
pnpm db:push
```

### Environment Variables

Make sure you have the following environment variables set in your `.env` file:

```
DATABASE_URL="your_database_url"
DIRECT_URL="your_direct_url"
TMDB_API_KEY="your_tmdb_api_key"  # Required for MAM data import
```

## MAM Data Import

The MAM (Movies to Watch Before You Die) data is imported using SQL files generated from JSON and CSV sources. The import process is split into multiple steps for better control and troubleshooting.

### Generating SQL Files

**1. Generate main MAM data (movies, participants, picks):**

```bash
pnpm mam:generate-sql
```

This script:
- Reads `data/db_2.json` and `data/mam_rev.json`
- Fetches TMDB data for movies (cached in `data/mam-movies-cache.json`)
- Generates SQL files:
  - `sql/mam-movies.sql` - Movie records
  - `sql/mam-participants.sql` - Participant records
  - `sql/mam-picks.sql` - Pick records (top picks and regular picks)

**2. Generate reviews SQL:**

```bash
pnpm mam:generate-reviews-sql
```

This script:
- Reads `data/mam_rev.json` and maps reviews to existing picks
- Generates `sql/mam-reviews.sql` - Updates existing picks with review text

**3. Generate special mentions SQL:**

```bash
pnpm mam:generate-special-mentions-sql --csv="data/MAMciones Especiales.csv"
```

This script:
- Reads the special mentions CSV file
- Fetches TMDB data for missing movies (if needed)
- Generates `sql/mam-special-mentions.sql` - Creates missing movies and special mention picks

### Importing SQL Files

**Import in this order:**

1. **Import main MAM data:**
   ```bash
   psql $DATABASE_URL -f sql/mam-movies.sql
   psql $DATABASE_URL -f sql/mam-participants.sql
   psql $DATABASE_URL -f sql/mam-picks.sql
   ```

2. **Import reviews (optional):**
   ```bash
   pnpm mam:import-reviews-sql
   # or directly:
   psql $DATABASE_URL -f sql/mam-reviews.sql
   ```

3. **Import special mentions:**
   ```bash
   pnpm mam:import-special-mentions-sql
   # or directly:
   psql $DATABASE_URL -f sql/mam-special-mentions.sql
   ```

4. **Refresh MAM scores (required after importing picks):**
   ```bash
   pnpm mam:refresh-scores
   ```

   This recalculates cached fields on movies (`mamTotalPicks`, `mamTotalPoints`, `mamAverageScore`, `mamRank`).

### Troubleshooting

**If imports fail or show 0 rows inserted:**

1. **Check for missing movies:**
   ```bash
   pnpm mam:check-special-mentions
   ```
   This diagnostic script shows which movies, participants, or picks are missing.

2. **Regenerate SQL files:**
   - If movies are missing, regenerate the special mentions SQL (it will fetch missing movies):
     ```bash
     pnpm mam:generate-special-mentions-sql --csv="data/MAMciones Especiales.csv"
     ```
   - If data sources changed, regenerate all SQL files:
     ```bash
     pnpm mam:generate-sql
     pnpm mam:generate-reviews-sql
     pnpm mam:generate-special-mentions-sql --csv="data/MAMciones Especiales.csv"
     ```

3. **Verify data exists:**
   - Check that `data/db_2.json`, `data/mam_rev.json`, and `data/MAMciones Especiales.csv` exist
   - Check that `TMDB_API_KEY` is set in your `.env` file
   - Check that participants exist in the database (they should be created by `mam-participants.sql`)

4. **Common issues:**
   - **0 rows inserted for special mentions**: Movies might be missing. The special mentions generator now creates missing movies automatically, but you may need to regenerate the SQL file.
   - **Movies not showing on MAM page**: Run `pnpm mam:refresh-scores` to update cached scores.
   - **Special mentions not showing**: Verify they were imported and that the query doesn't filter by `mamTotalPicks > 0` (special mentions have score 0).

### Notes

- SQL files use `ON CONFLICT` clauses, so re-running imports is safe (idempotent).
- TMDB data is cached in `data/mam-movies-cache.json` to avoid repeated API calls.
- The cache is shared between `mam:generate-sql` and `mam:generate-special-mentions-sql`.
- Special mentions can coexist with regular picks for the same movie+participant combination.

"# mmw-v2"
