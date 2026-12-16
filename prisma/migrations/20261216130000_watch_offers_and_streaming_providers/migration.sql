-- CreateEnum
CREATE TYPE "WatchOfferKind" AS ENUM ('FLATRATE', 'FREE', 'ADS', 'RENT');

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "streamingProviderIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- CreateTable
CREATE TABLE "MovieWatchOffer" (
    "id" SERIAL NOT NULL,
    "movieId" INTEGER NOT NULL,
    "country" TEXT NOT NULL,
    "providerId" INTEGER NOT NULL,
    "kind" "WatchOfferKind" NOT NULL,

    CONSTRAINT "MovieWatchOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchProvider" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "logoPath" TEXT,

    CONSTRAINT "WatchProvider_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MovieWatchOffer_country_kind_providerId_idx" ON "MovieWatchOffer"("country", "kind", "providerId");

-- CreateIndex
CREATE UNIQUE INDEX "MovieWatchOffer_movieId_country_providerId_kind_key" ON "MovieWatchOffer"("movieId", "country", "providerId", "kind");

-- AddForeignKey
ALTER TABLE "MovieWatchOffer" ADD CONSTRAINT "MovieWatchOffer_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovieWatchOffer" ADD CONSTRAINT "MovieWatchOffer_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "WatchProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BACKFILL
-- Everything below this marker is data-only and idempotent (ON CONFLICT DO NOTHING).
-- src/lib/api/watch-offers-backfill.integration.test.ts re-runs it, so keep it self-contained.
-- Derives offers and the provider catalogue from the stored JSON text
-- { flatrate, free, ads, rent }: arrays of { id, name, logoPath }.
-- A row that is not valid JSON, or has an unexpected shape, is skipped (never fails the migration).
DO $backfill$
DECLARE
  r RECORD;
  j JSONB;
  kind_key TEXT;
BEGIN
  FOR r IN SELECT "movieId", "country", "providers" FROM "MovieWatchProviders" LOOP
    BEGIN
      j := r."providers"::JSONB;
      IF jsonb_typeof(j) IS DISTINCT FROM 'object' THEN
        CONTINUE;
      END IF;

      FOREACH kind_key IN ARRAY ARRAY['flatrate', 'free', 'ads', 'rent'] LOOP
        IF jsonb_typeof(j -> kind_key) IS DISTINCT FROM 'array' THEN
          CONTINUE;
        END IF;

        INSERT INTO "WatchProvider" ("id", "name", "logoPath")
        SELECT DISTINCT ON ((e ->> 'id')::INTEGER)
          (e ->> 'id')::INTEGER,
          e ->> 'name',
          CASE WHEN jsonb_typeof(e -> 'logoPath') = 'string' THEN e ->> 'logoPath' END
        FROM jsonb_array_elements(j -> kind_key) AS e
        WHERE jsonb_typeof(e) = 'object'
          AND jsonb_typeof(e -> 'id') = 'number'
          AND jsonb_typeof(e -> 'name') = 'string'
        ON CONFLICT ("id") DO NOTHING;

        INSERT INTO "MovieWatchOffer" ("movieId", "country", "providerId", "kind")
        SELECT DISTINCT
          r."movieId",
          r."country",
          (e ->> 'id')::INTEGER,
          upper(kind_key)::"WatchOfferKind"
        FROM jsonb_array_elements(j -> kind_key) AS e
        WHERE jsonb_typeof(e) = 'object'
          AND jsonb_typeof(e -> 'id') = 'number'
          AND jsonb_typeof(e -> 'name') = 'string'
        ON CONFLICT ("movieId", "country", "providerId", "kind") DO NOTHING;
      END LOOP;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'watch offers backfill: skipped row (movie %, country %): %', r."movieId", r."country", SQLERRM;
    END;
  END LOOP;
END
$backfill$;
