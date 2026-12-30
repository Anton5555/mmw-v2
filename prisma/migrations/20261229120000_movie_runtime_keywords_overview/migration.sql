-- AlterTable
ALTER TABLE "Movie" ADD COLUMN     "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "overviewEs" TEXT,
ADD COLUMN     "runtime" INTEGER;

