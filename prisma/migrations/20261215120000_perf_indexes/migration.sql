-- DropIndex
DROP INDEX "MamPick_participantId_idx";

-- DropIndex
DROP INDEX "DailyRecommendation_date_idx";

-- DropIndex
DROP INDEX "YearTopPick_participantId_idx";

-- DropIndex
DROP INDEX "YearTopMovieStats_movieId_idx";

-- DropIndex
DROP INDEX "MovieGenre_movieId_idx";

-- DropIndex
DROP INDEX "MovieDirector_movieId_idx";

-- DropIndex
DROP INDEX "MovieCountry_movieId_idx";

-- DropIndex
DROP INDEX "ImdbLtaNomination_userId_idx";

-- DropIndex
DROP INDEX "ImdbLtaRating_userId_idx";

-- DropIndex
DROP INDEX "ImdbLtaSkip_userId_idx";

-- CreateTable
CREATE TABLE "rateLimit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "rateLimit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rateLimit_key_key" ON "rateLimit"("key");

-- CreateIndex
CREATE INDEX "MovieList_listId_idx" ON "MovieList"("listId");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE INDEX "event_month_day_idx" ON "event"("month", "day");
