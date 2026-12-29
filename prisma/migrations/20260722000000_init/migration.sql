-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "birthdate" DATE NOT NULL,
    "timezone" TEXT NOT NULL,
    "photoUrl" TEXT,
    "department" TEXT,
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyRunRecord" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "employeeIds" TEXT[],
    "succeeded" JSONB NOT NULL,
    "failed" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyRunRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosterApproval" (
    "date" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "posterPath" TEXT NOT NULL,
    "auditTrail" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosterApproval_pkey" PRIMARY KEY ("date","employeeId")
);

-- CreateTable
CREATE TABLE "DeliveryRecord" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "attempts" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Employee_optedOut_idx" ON "Employee"("optedOut");

-- CreateIndex
CREATE INDEX "DailyRunRecord_date_timezone_idx" ON "DailyRunRecord"("date", "timezone");

-- CreateIndex
CREATE INDEX "DeliveryRecord_date_employeeId_idx" ON "DeliveryRecord"("date", "employeeId");

