-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "recurrenceEndCount" INTEGER,
ADD COLUMN     "recurrenceEndDate" DATE,
ADD COLUMN     "recurrenceEndType" TEXT,
ADD COLUMN     "recurrenceFrequency" TEXT,
ADD COLUMN     "recurrenceInterval" INTEGER,
ADD COLUMN     "seriesId" TEXT,
ADD COLUMN     "seriesIndex" INTEGER;

-- CreateIndex
CREATE INDEX "Event_seriesId_idx" ON "Event"("seriesId");
