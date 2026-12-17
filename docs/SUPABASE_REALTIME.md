# Supabase Realtime setup (Board + Oscar results)

After a DB reset or new project, enable Realtime for the tables used by the app so live updates work.

## 1. Database Publications (Realtime)

In **Supabase Dashboard → Database → Publications** (or **Replication**):

- Ensure these tables are **enabled** (green toggle) for the Realtime publication (e.g. `supabase_realtime`):
  - **BoardPost** (board post-its)
  - **OscarCategory** (Oscar live results – winner updates)
  - **OscarBallot** (Oscar live results – score updates)

If they are missing, add them via the UI or run:

```sql
ALTER PUBLICATION supabase_realtime ADD TABLE "BoardPost";
ALTER PUBLICATION supabase_realtime ADD TABLE "OscarCategory";
ALTER PUBLICATION supabase_realtime ADD TABLE "OscarBallot";
```

## 2. Table access (RLS + GRANT)

The migration `supabase_rls_lockdown` sets this up and applies it to production on merge. RLS is on for every table in `public`. `anon` and `authenticated` have no grants except `SELECT` on the three realtime tables, and the policies below allow only `SELECT`. The Data API (`/rest/v1`, GraphQL) exposes nothing else. The app itself connects as the table owner through Prisma, which bypasses RLS (never add `FORCE ROW LEVEL SECURITY`).

The migration skips every statement that names `anon`/`authenticated` when those roles do not exist (CI and fresh local Postgres without `scripts/db/supabase-roles.sql`).

Recovery after a DB reset or a new Supabase project: run the SQL in `prisma/migrations/20261217120000_supabase_rls_lockdown/migration.sql` in the SQL editor (safe to re-run), then:

```sql
NOTIFY pgrst;
```

With RLS on, Realtime DELETE events carry only the primary key in `old` (`useBoardStream` only uses `old.id`).

## 3. RLS policies

`anon` may read only the three realtime tables, through these `SELECT` policies (`TO anon, authenticated USING (true)`):

- `realtime_read_board_post` on `BoardPost`
- `realtime_read_oscar_category` on `OscarCategory`
- `realtime_read_oscar_ballot` on `OscarBallot`

Older dashboard-made policies (`Allow anon read ... for realtime`) may still exist in production. They are `SELECT`-only and harmless.

## 4. Verify

- **Board:** Open `/board` in one tab, create a post in another; the first tab should update without refresh.
- **Oscar:** Open `/oscars/results` (after ceremony start), save a winner from `/oscars/admin`; the results page should update.

Use a normal browser (e.g. Chrome); the embedded Cursor browser can miss WebSocket updates.
