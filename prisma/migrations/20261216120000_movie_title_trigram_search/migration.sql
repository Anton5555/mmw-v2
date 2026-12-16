-- Trigram search on movie titles (global movie search). The extension is created
-- here by hand: Prisma ignores extensions without the postgresqlExtensions preview.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex
CREATE INDEX "Movie_title_trgm_idx" ON "Movie" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Movie_originalTitle_trgm_idx" ON "Movie" USING GIN ("originalTitle" gin_trgm_ops);
