-- AlterTable
ALTER TABLE "user" ADD COLUMN     "slug" TEXT;

-- Backfill: every existing user gets a profile slug. Priority: the linked MAM
-- participant's slug, then the linked year-top participant's slug (first by
-- createdAt) when not taken, then a slug from the name (accents folded, lowercase,
-- non-alphanumerics to "-", trimmed, 40 characters, "miembro" when empty).
-- Name collisions get -2, -3... in createdAt order. Close to slugifyName in
-- src/lib/users/slug.ts, but translate() folds only common Spanish/Latin
-- accents; rarer letters are dropped. Slugs never change after this, so that
-- only affects how a few old slugs look. The integration test runs the block between the markers.
-- BACKFILL START
DO $$
DECLARE
  member RECORD;
  base TEXT;
  candidate TEXT;
  suffix INTEGER;
BEGIN
  UPDATE "user" u
  SET "slug" = m."slug"
  FROM "MamParticipant" m
  WHERE m."userId" = u."id";

  UPDATE "user" u
  SET "slug" = y."slug"
  FROM (
    SELECT DISTINCT ON ("userId") "userId", "slug"
    FROM "YearTopParticipant"
    WHERE "userId" IS NOT NULL
    ORDER BY "userId", "createdAt", "id"
  ) y
  WHERE y."userId" = u."id"
    AND u."slug" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "user" o WHERE o."slug" = y."slug");

  FOR member IN
    SELECT "id", "name" FROM "user" WHERE "slug" IS NULL ORDER BY "createdAt", "id"
  LOOP
    base := COALESCE(
      NULLIF(
        trim(both '-' from left(
          regexp_replace(
            lower(translate(member."name", 'áàäâãåéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ', 'aaaaaaeeeeiiiiooooouuuuncAAAAAAEEEEIIIIOOOOOUUUUNC')),
            '[^a-z0-9]+', '-', 'g'
          ),
          40
        )),
        ''
      ),
      'miembro'
    );
    candidate := base;
    suffix := 1;
    WHILE EXISTS (SELECT 1 FROM "user" WHERE "slug" = candidate) LOOP
      suffix := suffix + 1;
      candidate := base || '-' || suffix;
    END LOOP;
    UPDATE "user" SET "slug" = candidate WHERE "id" = member."id";
  END LOOP;
END
$$;
-- BACKFILL END

-- CreateIndex (after the backfill, so it cannot fail on it)
CREATE UNIQUE INDEX "user_slug_key" ON "user"("slug");
