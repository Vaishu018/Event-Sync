-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "designation" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "employeeSeq" SERIAL NOT NULL,
ADD COLUMN     "phone" TEXT,
ALTER COLUMN "timezone" SET DEFAULT 'UTC';
