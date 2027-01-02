-- CreateEnum
CREATE TYPE "MemberFavoriteList" AS ENUM ('PODIUM', 'RUNNER_UP');

-- CreateTable
CREATE TABLE "MemberFavorite" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "movieId" INTEGER NOT NULL,
    "list" "MemberFavoriteList" NOT NULL,
    "position" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberFavorite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberFavorite_movieId_idx" ON "MemberFavorite"("movieId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberFavorite_userId_movieId_key" ON "MemberFavorite"("userId", "movieId");

-- AddForeignKey
ALTER TABLE "MemberFavorite" ADD CONSTRAINT "MemberFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberFavorite" ADD CONSTRAINT "MemberFavorite_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep the table out of the public Data API.
ALTER TABLE "MemberFavorite" ENABLE ROW LEVEL SECURITY;
