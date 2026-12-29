-- AlterTable
ALTER TABLE "EventPreparationTask" ADD COLUMN     "reminderScheduledFor" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "EventPreparationTask_status_reminderScheduledFor_idx" ON "EventPreparationTask"("status", "reminderScheduledFor");
