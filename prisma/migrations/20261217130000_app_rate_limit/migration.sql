-- CreateTable
CREATE TABLE "appRateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" BIGINT NOT NULL,

    CONSTRAINT "appRateLimit_pkey" PRIMARY KEY ("key")
);

-- Keep the table out of the Supabase Data API (the app connects as the table owner).
ALTER TABLE "appRateLimit" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "appRateLimit" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "appRateLimit" FROM authenticated;
  END IF;
END $$;
