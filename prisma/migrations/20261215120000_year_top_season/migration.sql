-- CreateEnum
CREATE TYPE "YearTopSeasonStatus" AS ENUM ('OPEN', 'CLOSED', 'PUBLISHED');


-- AlterTable
ALTER TABLE "YearTopPick" ADD COLUMN     "position" INTEGER;

-- CreateTable
CREATE TABLE "YearTopSeason" (
    "id" SERIAL NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "YearTopSeasonStatus" NOT NULL DEFAULT 'OPEN',
    "closesAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "YearTopSeason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YearTopDraft" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "movieId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YearTopDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "YearTopSeason_year_key" ON "YearTopSeason"("year");

-- CreateIndex
CREATE INDEX "YearTopDraft_userId_year_idx" ON "YearTopDraft"("userId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "YearTopDraft_userId_year_movieId_key" ON "YearTopDraft"("userId", "year", "movieId");

-- AddForeignKey
ALTER TABLE "YearTopDraft" ADD CONSTRAINT "YearTopDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YearTopDraft" ADD CONSTRAINT "YearTopDraft_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;

