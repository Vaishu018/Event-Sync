-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "messageTemplateId" TEXT;

-- CreateTable
CREATE TABLE "EventMessageTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventMessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventMessageTemplate_category_idx" ON "EventMessageTemplate"("category");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_messageTemplateId_fkey" FOREIGN KEY ("messageTemplateId") REFERENCES "EventMessageTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
