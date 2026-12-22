-- CreateTable
CREATE TABLE "ProcurementAuditLog" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "projectId" TEXT,
    "action" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userEmail" TEXT NOT NULL,
    "previousData" JSONB,
    "nextData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcurementAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProcurementAuditLog_entityType_entityId_createdAt_idx" ON "ProcurementAuditLog"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "ProcurementAuditLog_projectId_createdAt_idx" ON "ProcurementAuditLog"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "ProcurementAuditLog_createdAt_idx" ON "ProcurementAuditLog"("createdAt");
