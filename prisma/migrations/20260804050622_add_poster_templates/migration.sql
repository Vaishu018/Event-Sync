-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "posterTemplateId" TEXT;

-- CreateTable
CREATE TABLE "PosterTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosterTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PosterTemplate_isDefault_idx" ON "PosterTemplate"("isDefault");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_posterTemplateId_fkey" FOREIGN KEY ("posterTemplateId") REFERENCES "PosterTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
