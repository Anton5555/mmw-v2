-- Lock down the Supabase Data API (PostgREST / GraphQL).
--
-- The anon key ships to every browser (Realtime only). The app itself connects as the
-- table owner through Prisma, which bypasses RLS (no FORCE ROW LEVEL SECURITY here).
-- This migration also runs on plain Postgres (local, CI) that has no anon/authenticated
-- roles, so every statement naming those roles is guarded.

-- 1. Row-level security on every table in public, including _prisma_migrations.
--    Tables created later are NOT covered by this; the default privileges in step 4
--    keep anon/authenticated from getting grants on them, and a new migration should
--    enable RLS on them.
--    Only tables owned by the migrating role are altered: ENABLE ROW LEVEL SECURITY
--    errors on a table owned by someone else, which would fail the deploy (P3009).
--    Skipped tables are reported as warnings.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename, tableowner FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    IF t.tableowner = current_user THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    ELSE
      RAISE WARNING 'RLS not enabled on public.%: owned by %, not %', t.tablename, t.tableowner, current_user;
    END IF;
  END LOOP;
END
$$;

-- 2. Revoke every grant from anon/authenticated, then give back SELECT on the three
--    Realtime tables (postgres_changes needs it). Schema USAGE is left untouched.
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format(
        'GRANT SELECT ON public."BoardPost", public."OscarCategory", public."OscarBallot" TO %I',
        r
      );
    END IF;
  END LOOP;
END
$$;

-- 3. SELECT-only policies for Realtime (RLS is applied to the subscribing role).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    DROP POLICY IF EXISTS realtime_read_board_post ON public."BoardPost";
    CREATE POLICY realtime_read_board_post ON public."BoardPost"
      FOR SELECT TO anon, authenticated USING (true);

    DROP POLICY IF EXISTS realtime_read_oscar_category ON public."OscarCategory";
    CREATE POLICY realtime_read_oscar_category ON public."OscarCategory"
      FOR SELECT TO anon, authenticated USING (true);

    DROP POLICY IF EXISTS realtime_read_oscar_ballot ON public."OscarBallot";
    CREATE POLICY realtime_read_oscar_ballot ON public."OscarBallot"
      FOR SELECT TO anon, authenticated USING (true);
  END IF;
END
$$;

-- 4. Objects created later by the migration owner start with no anon/authenticated access.
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END
$$;

-- Functions are executable by PUBLIC by default, which includes anon/authenticated.
-- Affects only functions created later by the migrating role.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
