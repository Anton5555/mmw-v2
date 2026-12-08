-- CreateEnum
CREATE TYPE "ListStatus" AS ENUM ('OPEN', 'CLOSED', 'PUBLISHED');

-- AlterTable
ALTER TABLE "List" ADD COLUMN     "ownerId" TEXT,
ADD COLUMN     "status" "ListStatus" NOT NULL DEFAULT 'PUBLISHED';

-- AlterTable
ALTER TABLE "MovieList" ADD COLUMN     "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "addedById" TEXT;

-- CreateIndex
CREATE INDEX "List_status_idx" ON "List"("status");

-- AddForeignKey
ALTER TABLE "List" ADD CONSTRAINT "List_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovieList" ADD CONSTRAINT "MovieList_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

