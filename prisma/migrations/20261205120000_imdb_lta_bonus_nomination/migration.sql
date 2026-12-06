-- CreateEnum
CREATE TYPE "ImdbLtaNominationSource" AS ENUM ('PHASE1', 'BONUS');

-- AlterTable
ALTER TABLE "ImdbLtaConfig" ADD COLUMN     "bonusNominationClosedAt" TIMESTAMP(3),
ADD COLUMN     "bonusNominationEndsAt" TIMESTAMP(3),
ADD COLUMN     "bonusNominationOpenedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ImdbLtaNomination" ADD COLUMN     "source" "ImdbLtaNominationSource" NOT NULL DEFAULT 'PHASE1';

