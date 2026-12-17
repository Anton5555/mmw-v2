# Supabase RLS lockdown

## Goal

The Supabase anon key ships to every browser (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, used only for Realtime). No migration enables row-level security, so if production keeps Supabase's default grants, anyone with that key can read or write `user`, `account`, `session` and every other table through the Supabase Data API (`/rest/v1/*`, GraphQL). Close that from the database side, in a migration, while Realtime for `BoardPost`, `OscarCategory` and `OscarBallot` keeps working.

## Decisions

- User chose: a Prisma migration (applied to production by the Vercel production build on merge), not a hand-run script.
- The app connects as the table owner (Prisma, `DATABASE_URL`/`DIRECT_URL`), which bypasses RLS because no table uses `FORCE ROW LEVEL SECURITY`. Do not add `FORCE`.
- Realtime keeps today's behaviour: `anon` can `SELECT` the three realtime tables (needed for `postgres_changes`, which applies RLS for the subscribing role). `authenticated` gets the same, since the browser client could carry it.
- Local databases and CI (`embedded-postgres`, user `test`) have no `anon` / `authenticated` roles. The migration must succeed there: every GRANT/REVOKE/POLICY that names those roles runs only when the role exists (`DO $$ ... IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') ...`). `ENABLE ROW LEVEL SECURITY` runs everywhere.

## Rules touched

- CLAUDE.md: migrations via `pnpm db:migrate:create <name>` (does not apply), review SQL, `pnpm db:migrate:deploy` locally. Never run against production by hand. Do not reset or scrub a database.
- ARCHITECTURE "Realtime" and docs/SUPABASE_REALTIME.md.

## Changes

1. Migration `supabase_rls_lockdown` (create with `pnpm db:migrate:create supabase_rls_lockdown`; there is no schema change, so the generated file will be empty — write the SQL by hand into it). The SQL, in one file:
   - A `DO` block that loops over every table in schema `public` (`pg_tables where schemaname = 'public'`, including `_prisma_migrations`) and runs `ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY` (use `format`). Tables created later are covered by step 3's default privileges, not RLS; note that in a comment.
   - If role `anon` exists (and separately `authenticated`): `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated`, same for `ALL SEQUENCES` and `ALL FUNCTIONS` (functions: `REVOKE EXECUTE`), then `GRANT SELECT` on `public."BoardPost"`, `public."OscarCategory"`, `public."OscarBallot"` to those roles.
   - Policies (idempotent: `DROP POLICY IF EXISTS` first, using fixed names such as `realtime_read_board_post`) `FOR SELECT TO anon, authenticated USING (true)` on those three tables, created only when both roles exist. Production may already have dashboard-made policies with other names; leaving them is harmless (they are SELECT-only per the doc).
   - Default privileges, only when `anon` exists: `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;` and the same for SEQUENCES and FUNCTIONS. This affects objects later created by the role running the migration (the owner), which is the role Prisma migrations use.
   - Do not touch schemas other than `public`, `USAGE` on the schema (Realtime needs it), `service_role`, or the realtime publication.
2. Apply locally: `pnpm db:migrate:deploy` (local DB on port 5433, from `.env` in this worktree). Then verify with `psql` or a script that RLS is on for every public table: `select tablename from pg_tables where schemaname='public' and not rowsecurity` returns nothing.
3. Test against a database that has the Supabase roles: run `scripts/db/supabase-roles.sql` logic is already present locally (the dev DB was restored with it), so on the local DB also check `select grantee, table_name, privilege_type from information_schema.role_table_grants where grantee in ('anon','authenticated')` lists only SELECT on the three tables, and the three policies exist (`pg_policies`).
4. Confirm the app still works on the local DB: start nothing yourself; run `pnpm test` (unit) and `pnpm test:integration` if it exists (integration tests apply all migrations to a throwaway Postgres without the Supabase roles — this proves the role guards work).

## Tests

- No new unit test (pure SQL). The integration suite applying migrations on a role-less Postgres is the test for the guards; the local-DB queries above are the test for the Supabase case. Report their output.

## Docs

- docs/SUPABASE_REALTIME.md: section 2 and 3 now say the migration `supabase_rls_lockdown` sets RLS, grants and policies; the manual SQL stays only as the recovery recipe after a DB reset, and must say RLS is on for every table and that `anon` may read only the three realtime tables.
- docs/ARCHITECTURE.md "Security": add one bullet: RLS on every public table, `anon`/`authenticated` revoked except SELECT on the three realtime tables (migration `supabase_rls_lockdown`); the Data API exposes nothing else.
- docs/DECISIONS.md: entry "Lock down the Supabase Data API in a migration" (**Verified**): why (public anon key + default grants), rejected: hand-run SQL (drifts after a reset), disabling the Data API in the dashboard only (not versioned).

## Out of scope

- Moving Realtime to Supabase Broadcast or authenticated channels.
- Hiding `OscarBallot.userId`/`score` from anon (current behaviour, needed by the live results stream).
