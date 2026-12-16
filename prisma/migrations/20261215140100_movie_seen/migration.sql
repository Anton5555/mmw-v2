-- CreateTable
CREATE TABLE "MovieSeen" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "movieId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MovieSeen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MovieSeen_movieId_idx" ON "MovieSeen"("movieId");

-- CreateIndex
CREATE UNIQUE INDEX "MovieSeen_userId_movieId_key" ON "MovieSeen"("userId", "movieId");

-- AddForeignKey
ALTER TABLE "MovieSeen" ADD CONSTRAINT "MovieSeen_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovieSeen" ADD CONSTRAINT "MovieSeen_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
