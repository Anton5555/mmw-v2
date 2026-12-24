-- AlterTable
ALTER TABLE "event" ADD COLUMN     "discordEventId" TEXT,
ADD COLUMN     "discordSync" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "discordSyncFailed" BOOLEAN NOT NULL DEFAULT false;

